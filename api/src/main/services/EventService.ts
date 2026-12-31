import { Server as SocketIOServer, Socket } from 'socket.io';
import { Server } from 'http';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { v7 as uuidv7 } from 'uuid';
import { LeanOrganization, OrganizationMember } from '../types/models/Organization';
import { computeContractVersion } from '../utils/contracts/version';

export type ContractEventCode = 'CONTRACT_CREATED' | 'CONTRACT_NOVATED' | 'CONTRACT_DELETED' | 'CONTRACT_RENEWED';

/**
 * Identity of one event, the same in every copy of it (every connection, every
 * instance behind the Redis adapter), so that consumers can drop duplicates.
 *
 * - `eventId`: UUIDv7 (RFC 9562). Opaque for comparison; it sorts roughly by
 *   emission time, which is not the order in which changes were stored, so it
 *   must not be used to order changes.
 * - `occurredAt`: ISO 8601 (UTC, milliseconds), this server's clock when the
 *   change was stored (taken when the write returned).
 */
export interface EventEnvelope {
  eventId: string;
  occurredAt: string;
}

/** Payload of the `message` events of the `/contracts` namespace. */
export interface ContractEvent extends EventEnvelope {
  code: ContractEventCode;
  details: { userId: string; organizationId: string; contractVersion: string | null; services: string[] };
}

/** A new event identity. `occurredAt` defaults to now, for emitters called right after their write. */
export function eventEnvelope(occurredAt: Date = new Date()): EventEnvelope {
  const at = Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt;
  return { eventId: uuidv7(), occurredAt: at.toISOString() };
}

type PricingEvent = EventEnvelope & {
  code: 'PRICING_CREATED' | 'PRICING_ACTIVATED' | 'PRICING_ARCHIVED' | 'SERVICE_DISABLED';
  details: { serviceName: string; pricingVersion?: string };
};

type Channel = '/contracts' | '/pricings';

/** Socket.IO room of an organization in either namespace. */
const organizationRoom = (organizationId: string) => `organization:${organizationId}`;

/**
 * Organization an event connection may listen to. Organization API keys
 * (any scope) listen to their organization; user API keys must name, in the
 * handshake (`auth.organizationId` or `organizationId` query parameter), an
 * organization they own or are a member of (platform ADMIN users: any).
 */
async function authorizeEvents(handshake: any): Promise<string> {
  // Loaded lazily: the container registers this service, so a static import would be circular.
  const container = (await import('../config/container')).default;
  const { rejectionOrOutage, InvalidApiKeyError } = await import('../middlewares/AuthMiddleware');
  /**
   * A lookup that tells a refused credential (`InvalidApiKeyError`, with
   * `invalid` as the message) apart from a database that cannot answer, which
   * is reported as unavailable, as the HTTP middleware answers 503.
   */
  const lookup = async <T>(run: () => Promise<T>, invalid: string): Promise<T> => {
    try {
      return await rejectionOrOutage(run, invalid);
    } catch (error) {
      if (error instanceof InvalidApiKeyError) throw new Error(invalid);
      throw new Error('Authentication is temporarily unavailable; retry shortly');
    }
  };
  const header = handshake.headers?.['x-api-key'];
  const apiKey: unknown = handshake.auth?.apiKey ?? (Array.isArray(header) ? header[0] : header);

  if (typeof apiKey !== 'string' || apiKey.length === 0) {
    throw new Error('API Key not found. Connect with auth: { apiKey } or an x-api-key header');
  }

  if (apiKey.startsWith('org_')) {
    const organization: LeanOrganization = await lookup(
      () => container.resolve('organizationRepository').findByApiKey(apiKey),
      'Invalid Organization API Key'
    );
    if (!organization?.id) throw new Error('Invalid Organization API Key');
    return String(organization.id);
  }

  if (apiKey.startsWith('usr_')) {
    const user: any = await lookup(
      () => container.resolve('userService').findByApiKey(apiKey),
      'Invalid User API Key'
    );
    const organizationId = handshake.auth?.organizationId ?? handshake.query?.organizationId;
    if (typeof organizationId !== 'string' || !organizationId) {
      throw new Error('User API keys must name the organization: auth: { apiKey, organizationId }');
    }
    let organization: LeanOrganization | null = null;
    try {
      organization = await container.resolve('organizationService').findById(organizationId);
    } catch {
      organization = null;
    }
    const isMember = organization && (organization.owner === user.username ||
      organization.members?.some((member: OrganizationMember) => member.username === user.username));
    if (!organization || (!isMember && user.role !== 'ADMIN')) {
      throw new Error('You are not a member of this organization');
    }
    return String(organization.id ?? organizationId);
  }

  throw new Error('Invalid API Key format. API Keys must start with "usr_" or "org_"');
}

/**
 * Servicio encargado de gestionar eventos en tiempo real usando WebSockets.
 * Este servicio permite emitir eventos a los clientes conectados.
 */
class EventService {
  private io: SocketIOServer | null = null;
  private pubClient?: ReturnType<typeof createClient>;
  private subClient?: ReturnType<typeof createClient>;
  // Credentials stay in this process; socket.data and Redis carry no API key.
  private authorizers = new WeakMap<Socket, () => Promise<string>>();
  private delivery: Record<Channel, Promise<void>> = {
    '/contracts': Promise.resolve(),
    '/pricings': Promise.resolve(),
  };

  /**
   * Inicializa el servicio de eventos con un servidor HTTP.
   * @param server - El servidor HTTP de la aplicación
   */
  async initialize(server: Server): Promise<void> {
    this.io = new SocketIOServer(server, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST']
      },
      path: '/events',
      transports: ['websocket']
    });

    // Configuración del adaptador Redis para Socket.IO
    if (process.env.REDIS_URL) {
      this.pubClient = createClient({ url: process.env.REDIS_URL });
      this.subClient = this.pubClient.duplicate();
      this.pubClient.on('error', error => console.error('Event publisher', error.message));
      this.subClient.on('error', error => console.error('Event subscriber', error.message));
      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);
      this.io.adapter(createAdapter(this.pubClient, this.subClient, {
        key: process.env.REDIS_SOCKET_KEY ?? 'space:socket.io'
      }));
    }

    this.setupNamespace('/contracts');
    this.setupNamespace('/pricings');

    // Only the receiving instance has the credentials to authorize delivery.
    const contracts = this.io.of('/contracts');
    contracts.on('contract-event', (event: ContractEvent) =>
      this.queueEvent('/contracts', event.details.organizationId, event));
    this.io.of('/pricings').on('pricing-event', (organizationId: string, event: PricingEvent) =>
      this.queueEvent('/pricings', organizationId, event));
    contracts.on('contract-access-changed', () => {
      void this.revalidateLocalConnections().catch(error => {
        console.error('Event connections could not be revalidated', (error as Error).message);
      });
    });
  }

  private setupNamespace(channel: Channel): void {
    const io = this.io;
    if (!io) return;
    const namespace = io.of(channel);

    namespace.use((socket, next) => {
      const header = socket.handshake.headers['x-api-key'];
      const proof = Object.freeze({ auth: Object.freeze({
        apiKey: socket.handshake.auth?.apiKey ?? (Array.isArray(header) ? header[0] : header),
        organizationId: socket.handshake.auth?.organizationId ?? socket.handshake.query?.organizationId,
      }) });
      const authorize = () => authorizeEvents(proof);
      authorize()
        .then(organizationId => {
          if (this.io !== io || socket.conn.readyState !== 'open') {
            next(new Error('Connection closed during authentication'));
            return;
          }
          socket.data.organizationId = organizationId;
          this.authorizers.set(socket, authorize);
          next();
        })
        .catch((error: Error) => next(new Error(error.message)));
    });

    namespace.on('connection', socket => {
      socket.join(organizationRoom(socket.data.organizationId));
      socket.once('disconnect', () => this.authorizers.delete(socket));
    });
  }

  private async socketAuthorized(socket: Socket): Promise<boolean> {
    const authorize = this.authorizers.get(socket);
    if (!authorize || !socket.connected || !this.io) return false;
    try {
      const organizationId = await authorize();
      // A concurrent revocation/close may have disconnected it during the read.
      if (!socket.connected || !this.io || this.authorizers.get(socket) !== authorize) return false;
      if (organizationId === socket.data.organizationId) return true;
    } catch {
      // Lost authority or an unavailable database: do not deliver private data.
    }
    socket.disconnect();
    return false;
  }

  private async revalidateLocalConnections(): Promise<void> {
    if (!this.io) return;
    const sockets = [...this.io.of('/contracts').sockets.values(), ...this.io.of('/pricings').sockets.values()];
    await Promise.all(sockets.map(socket => this.socketAuthorized(socket)));
  }

  /** Called after persisted key, membership, ownership or user authority changes. */
  async revalidateEventConnections(): Promise<void> {
    if (!this.io) return;
    try {
      if (this.pubClient?.isReady) this.io.of('/contracts').serverSideEmit('contract-access-changed');
    } catch (error) {
      console.error('Contract access change could not be broadcast', (error as Error).message);
    }
    // A failed control broadcast must still revalidate this instance. Other
    // instances independently recheck permission before their next delivery.
    try {
      await this.revalidateLocalConnections();
    } catch (error) {
      console.error('Event connections could not be revalidated', (error as Error).message);
    }
  }

  private queueEvent(channel: Channel, organizationId: string, event: ContractEvent | PricingEvent): void {
    const io = this.io;
    if (!io) return;
    // A connection opened while an earlier delivery waits on the database must not receive old events.
    const sockets = [...io.of(channel).sockets.values()]
      .filter(socket => socket.data.organizationId === organizationId);
    this.delivery[channel] = this.delivery[channel].then(async () => {
      if (this.io !== io) return;
      await Promise.all(sockets.map(async socket => {
        if (await this.socketAuthorized(socket) && this.io === io && socket.connected) {
          socket.emit('message', event);
          // A second spelling of the same activation, including on Redis peers.
          if (event.code === 'PRICING_ACTIVATED') {
            socket.emit('message', { ...event, code: 'PRICING_ACTIVED' });
          }
        }
      }));
    }).catch(error => {
      // One failed notification must not poison the queue or fail a mutation.
      console.error('Event could not be delivered', (error as Error).message);
    });
  }

  /**
   * Emit a contract event to the connections of the contract's organization.
   * Call it after the change is persisted. It never throws: a notification
   * failure must not fail the change that was already made.
   *
   * @param options.occurredAt when the change was stored (taken right after the
   *        write returned); defaults to now.
   */
  emitContractEvent(
    code: ContractEventCode,
    contract: any,
    options: { deleted?: boolean; occurredAt?: Date } = {}
  ): void {
    try {
      if (!this.io || !contract?.organizationId || !contract?.userContact?.userId) return;
      const contractedServices = contract.contractedServices instanceof Map
        ? Object.fromEntries(contract.contractedServices)
        : contract.contractedServices ?? {};
      const event: ContractEvent = {
        code,
        ...eventEnvelope(options.occurredAt),
        details: {
          userId: contract.userContact.userId,
          organizationId: String(contract.organizationId),
          contractVersion: options.deleted ? null : computeContractVersion(contract),
          services: Object.keys(contractedServices),
        },
      };
      this.queueEvent('/contracts', event.details.organizationId, event);
      if (this.pubClient?.isReady) this.io.of('/contracts').serverSideEmit('contract-event', event);
    } catch (error) {
      console.error('Contract event could not be emitted', (error as Error).message);
    }
  }

  async close() {
    const io = this.io;
    this.io = null;
    this.authorizers = new WeakMap();
    if (io) await new Promise<void>(resolve => io.close(() => resolve()));
    if (this.pubClient?.isOpen) await this.pubClient.quit();
    if (this.subClient?.isOpen) await this.subClient.quit();
  }

  private emitPricingEvent(organizationId: string, code: PricingEvent['code'], serviceName: string, pricingVersion?: string): void {
    if (!this.io || !organizationId) return;
    try {
      const event: PricingEvent = {
        code,
        ...eventEnvelope(),
        details: pricingVersion === undefined ? { serviceName } : { serviceName, pricingVersion },
      };
      const id = String(organizationId);
      this.queueEvent('/pricings', id, event);
      if (this.pubClient?.isReady) this.io.of('/pricings').serverSideEmit('pricing-event', id, event);
    } catch (error) {
      console.error('Pricing event could not be emitted', (error as Error).message);
    }
  }

  emitPricingCreatedMessage(serviceName: string, pricingVersion: string, organizationId: string): void {
    this.emitPricingEvent(organizationId, 'PRICING_CREATED', serviceName, pricingVersion);
  }

  emitPricingActivatedMessage(serviceName: string, pricingVersion: string, organizationId: string): void {
    this.emitPricingEvent(organizationId, 'PRICING_ACTIVATED', serviceName, pricingVersion);
  }

  emitPricingArchivedMessage(serviceName: string, pricingVersion: string, organizationId: string): void {
    this.emitPricingEvent(organizationId, 'PRICING_ARCHIVED', serviceName, pricingVersion);
  }

  emitServiceDisabledMessage(serviceName: string, organizationId: string): void {
    this.emitPricingEvent(organizationId, 'SERVICE_DISABLED', serviceName);
  }
}

export default EventService;
