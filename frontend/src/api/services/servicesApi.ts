import axios from '@/lib/axios';
import type { Pricing, RetrievedService, Service } from '@/types/Services';
import { archiveFallback } from '@/lib/workspace';

const DEFAULT_TIMEOUT = 5000;

const servicePath = (organizationId: string, serviceName: string) =>
  `/organizations/${encodeURIComponent(organizationId)}/services/${encodeURIComponent(serviceName)}`;

export interface NewContractsPricing {
  version: string;
  source: 'default' | 'latest-active' | 'sphere-policy';
  yamlUrl: string;
}

export async function getService(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  signal?: AbortSignal
): Promise<RetrievedService> {
  return (
    await axios.get(servicePath(organizationId, serviceName), {
      headers: { 'x-api-key': apiKey },
      timeout: DEFAULT_TIMEOUT,
      signal,
    })
  ).data;
}

export async function getNewContractsPricing(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  signal?: AbortSignal
): Promise<NewContractsPricing> {
  return (
    await axios.get(`${servicePath(organizationId, serviceName)}/pricings/new-contracts`, {
      headers: { 'x-api-key': apiKey },
      timeout: DEFAULT_TIMEOUT,
      signal,
    })
  ).data;
}

export async function setDefaultVersion(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  defaultVersion: string | null
): Promise<RetrievedService> {
  return (
    await axios.put(
      servicePath(organizationId, serviceName),
      { defaultVersion },
      {
        headers: { 'x-api-key': apiKey },
        timeout: DEFAULT_TIMEOUT,
      }
    )
  ).data;
}

/** Listing metadata already contains version locators. Fetch full YAML only on detail pages. */
export async function getServicePage(
  apiKey: string,
  organizationId: string,
  params: Record<string, boolean | number | string>,
  signal?: AbortSignal
): Promise<RetrievedService[]> {
  const { data } = await axios.get<RetrievedService[]>(
    `/organizations/${encodeURIComponent(organizationId)}/services`,
    {
      headers: { 'x-api-key': apiKey },
      params,
      signal,
      timeout: DEFAULT_TIMEOUT,
    }
  );
  return data;
}

export async function getServiceDirectory(
  apiKey: string,
  organizationId: string,
  signal: AbortSignal,
  disabled = false
) {
  const services: RetrievedService[] = [];
  const limit = 100;
  for (let page = 1; ; page++) {
    const batch = await getServicePage(
      apiKey,
      organizationId,
      { page, limit, order: 'asc', disabled },
      signal
    );
    services.push(...batch);
    if (batch.length < limit) return services;
  }
}

export async function getPricingsFromService(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  pricingStatus: 'active' | 'archived' = 'active'
): Promise<Pricing[]> {
  return axios
    .get(
      `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings?pricingStatus=${pricingStatus}`,
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        timeout: DEFAULT_TIMEOUT,
      }
    )
    .then(response => {
      return response.data;
    })
    .catch(() => {
      throw new Error(
        `Failed to retrieve pricings for service ${serviceName}. Please try again later.`
      );
    });
}

export async function getPricingVersion(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  version: string
): Promise<Pricing | null> {
  return axios
    .get(
      `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings/${version}`,
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        timeout: DEFAULT_TIMEOUT,
      }
    )
    .then(response => response.data as Pricing)
    .catch(() => null);
}

/**
 * The stored Pricing2Yaml file of a pricing version. Pricing files are not
 * served as static files: they are only readable through this authorised route.
 */
export async function getPricingYaml(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  version: string
): Promise<string> {
  return axios
    .get(
      `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings/${encodeURIComponent(version)}`,
      {
        headers: {
          'x-api-key': apiKey,
        },
        params: { format: 'yaml' },
        responseType: 'text',
        transformResponse: data => data,
        timeout: DEFAULT_TIMEOUT,
      }
    )
    .then(response => response.data as string)
    .catch(error => {
      let message = error.response?.data?.error || error.message;
      if (typeof error.response?.data === 'string') {
        try {
          message = JSON.parse(error.response.data).error ?? message;
        } catch {
          // not JSON
        }
      }
      throw new Error(
        `Failed to retrieve the YAML file of pricing version ${version}. Error: ${message}`
      );
    });
}

export async function changePricingAvailability(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  version: string,
  to: 'active' | 'archived'
) {
  const body =
    to === 'archived'
      ? archiveFallback(
          await getPricingsFromService(apiKey, organizationId, serviceName, 'active'),
          version
        )
      : {};

  return axios
    .put(
      `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings/${version}?availability=${to}`,
      body,
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        timeout: DEFAULT_TIMEOUT,
      }
    )
    .then(response => {
      return response.data;
    })
    .catch(error => {
      throw new Error(
        `Failed to change availability for pricing version ${version} in service ${serviceName}. Error: ${
          error.response?.data?.error || error.message
        }`
      );
    });
}

export async function createService(
  apiKey: string,
  organizationId: string,
  iPricing: File | string
): Promise<Service> {
  // If a File is provided, send multipart/form-data; if a string (URL) is provided, send JSON payload
  if (typeof iPricing === 'string') {
    return axios
      .post(
        `/organizations/${organizationId}/services`,
        { pricing: iPricing },
        {
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
          },
          timeout: DEFAULT_TIMEOUT,
        }
      )
      .then(async response => response.data as Service)
      .catch(error => {
        throw new Error(
          'Failed to create service. Error: ' + (error.response?.data?.error || error.message)
        );
      });
  }

  const formData = new FormData();
  formData.append('pricing', iPricing);

  return axios
    .post(`/organizations/${organizationId}/services`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'x-api-key': apiKey,
      },
      timeout: DEFAULT_TIMEOUT,
    })
    .then(async response => response.data as Service)
    .catch(error => {
      throw new Error(
        'Failed to create service. Error: ' + (error.response?.data?.error || error.message)
      );
    });
}

export async function addPricingVersion(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  iPricing: File | string
): Promise<Service> {
  if (typeof iPricing === 'string') {
    return axios
      .post(
        `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings`,
        { pricing: iPricing },
        {
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
          },
          timeout: DEFAULT_TIMEOUT,
        }
      )
      .then(response => response.data as Service)
      .catch(error => {
        throw new Error(
          'Failed to create pricing version. Error: ' +
            (error.response?.data?.error || error.message)
        );
      });
  }

  const formData = new FormData();
  formData.append('pricing', iPricing);

  return axios
    .post(
      `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings`,
      formData,
      {
        headers: {
          'Content-Type': 'multipart/form-data',
          'x-api-key': apiKey,
        },
        timeout: DEFAULT_TIMEOUT,
      }
    )
    .then(async response => response.data as Service)
    .catch(error => {
      throw new Error(
        'Failed to create pricing version. Error: ' + (error.response?.data?.error || error.message)
      );
    });
}

export async function disableService(
  apiKey: string,
  organizationId: string,
  serviceName: string
): Promise<boolean> {
  return axios
    .delete(`/organizations/${organizationId}/services/${serviceName}`, {
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      timeout: DEFAULT_TIMEOUT,
    })
    .then(response => {
      return response.status === 204;
    })
    .catch(error => {
      throw new Error(
        `Failed to disable service ${serviceName}. Error: ${
          error.response?.data?.error || error.message
        }`
      );
    });
}

export async function deletePricingVersion(
  apiKey: string,
  organizationId: string,
  serviceName: string,
  version: string
): Promise<boolean> {
  return axios
    .delete(
      `/organizations/${organizationId}/services/${encodeURIComponent(serviceName)}/pricings/${version}`,
      {
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
        },
        timeout: DEFAULT_TIMEOUT,
      }
    )
    .then(response => {
      return response.status === 204;
    })
    .catch(error => {
      throw new Error(
        `Failed to delete pricing version ${version} for service ${serviceName}. Error: ${
          error.response?.data?.error || error.message
        }`
      );
    });
}
