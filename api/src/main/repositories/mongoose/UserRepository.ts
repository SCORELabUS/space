import type { Favorite } from '../../types/models/Favorite';
import bcrypt from 'bcryptjs';
import { toPlainObject } from '../../utils/mongoose';
import RepositoryBase from '../RepositoryBase';
import UserMongoose from './models/UserMongoose';
import { LeanUser } from '../../types/models/User';
import { UserRole } from '../../types/permissions';
import { generateUserApiKey } from '../../utils/users/helpers';

class UserRepository extends RepositoryBase {
  async favorites(id: string) {
    const profile = await UserMongoose.findById(id).select('favorites').lean();
    if (!profile) throw new Error('Missing user');
    return profile.favorites ?? [];
  }

  async editFavorite(id: string, favorite: Favorite, add: boolean) {
    // Conditional writes preserve concurrent edits made from other devices.
    if (add) {
      await UserMongoose.updateOne(
        { _id: id, 'favorites.path': { $ne: favorite.path }, 'favorites.199': { $exists: false } },
        { $push: { favorites: { $each: [favorite], $position: 0 } } }
      );
    } else {
      await UserMongoose.updateOne({ _id: id }, { $pull: { favorites: { path: favorite.path } } });
    }
    return this.favorites(id);
  }

  async findBySphereIdentity(issuer: string, subject: string): Promise<LeanUser | null> {
    const user = await UserMongoose.findOne({ 'sphereIdentity.issuer': issuer, 'sphereIdentity.subject': subject });
    return user ? user.toObject({ virtuals: true }) as unknown as LeanUser : null;
  }

  async findByScoretechIdentity(issuer: string, subject: string): Promise<LeanUser | null> {
    const user = await UserMongoose.findOne({
      'scoretechIdentity.issuer': issuer,
      'scoretechIdentity.subject': subject,
    }).select('-password -apiKey');
    return user ? user.toObject({ virtuals: true }) as unknown as LeanUser : null;
  }

  async syncScoretechUsername(userId: string, issuer: string, subject: string, email: string, identityAlias: string) {
    const identity = { _id: userId, 'scoretechIdentity.issuer': issuer, 'scoretechIdentity.subject': subject };
    try {
      await UserMongoose.updateOne({
        ...identity,
        $or: [{ scoretechEmail: { $ne: email } }, { identityAlias: { $ne: identityAlias } }],
      }, { $set: { scoretechEmail: email, identityAlias } });
    } catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 11000
        || !('keyPattern' in error) || (error.keyPattern as { scoretechEmail?: number } | undefined)?.scoretechEmail !== 1) {
        throw error;
      }
      // A changed email never transfers a binding from another SPACE account.
      await UserMongoose.updateOne({ ...identity, identityAlias: { $ne: identityAlias } }, { $set: { identityAlias } });
    }
  }

  async findIdentityAliases(usernames: string[]) {
    const users = await UserMongoose.find({ username: { $in: usernames }, identityAlias: { $type: 'string' } })
      .select('username identityAlias -_id').lean();
    return new Map(users.map(user => [user.username, user.identityAlias]));
  }

  async legacyPasswordAccount(query: { username: string } | { _id: string }, password?: string) {
    const document = await UserMongoose.findOne({
      ...query, scoretechIdentity: { $exists: false }, password: { $type: 'string' },
    }).select('username role password');
    // Use a fixed dummy hash when the account is missing or already linked.
    const dummy = '$2b$10$123456789012345678901uA5EP1vebA2KgfkQtHAl2u1dqEOdPS6m';
    if (password !== undefined && !await bcrypt.compare(password, document?.password ?? dummy)) return null;
    if (!document?.password) return null;
    return {
      user: { id: document.id, username: document.username, role: document.role, apiKey: '' } satisfies LeanUser,
      passwordHash: document.password,
    };
  }

  async hasScoretechEmailConflict(email: string, exceptUserId?: string) {
    return Boolean(await UserMongoose.exists({
      $or: [{ scoretechEmail: email }, { username: email }],
      ...(exceptUserId ? { _id: { $ne: exceptUserId } } : {}),
    }).collation({ locale: 'en', strength: 2 }));
  }

  async linkScoretechIdentity(userId: string, passwordHash: string, issuer: string, subject: string, email: string) {
    const result = await UserMongoose.updateOne({
      _id: userId, password: passwordHash, scoretechIdentity: { $exists: false },
    }, { $set: { scoretechIdentity: { issuer, subject }, scoretechEmail: email } });
    return result.modifiedCount === 1;
  }

  async sphereConnection(userId: string) {
    const user = await UserMongoose.findById(userId).select('+sphereIdentity');
    if (!user) throw new Error('User no longer exists');
    return { linked: Boolean(user.sphereIdentity), hasPassword: Boolean(user.password) };
  }

  async linkSphereIdentity(userId: string, issuer: string, subject: string) {
    return UserMongoose.findOneAndUpdate({ _id: userId, sphereIdentity: { $exists: false } },
      { $set: { sphereIdentity: { issuer, subject } } }, { new: true });
  }

  async deleteCreatedFederatedUser(userId: string) {
    await UserMongoose.deleteOne({ _id: userId, password: { $exists: false } });
  }


  async findAll(query?: any): Promise<LeanUser[]> {
    try {
      const users = await UserMongoose.find(query || {}, { password: 0, apiKey: 0 }).exec();
      return users.map(user => user.toObject({ getters: true, virtuals: true, versionKey: false }) as unknown as LeanUser);
    } catch (err) {
      return [];
    }
  }

  private searchFilter(query: string, includeAliases: boolean) {
    const match = { $regex: query, $options: 'i' };
    return includeAliases ? { $or: [{ username: match }, { identityAlias: match }] } : { username: match };
  }

  async find(username: string, limit: number = 10, offset: number = 0, includeAliases = false): Promise<LeanUser[]> {
    try {
      const users = await UserMongoose.find(this.searchFilter(username, includeAliases))
        .select(includeAliases ? '-password' : '-password -identityAlias').skip(offset).limit(limit).exec();
      return users.map(user => user.toObject({ getters: true, virtuals: true, versionKey: false }) as unknown as LeanUser);
    } catch (err) {
      return [];
    }
  }

  async count(query: string = '', includeAliases = false) {
    try {
      return await UserMongoose.countDocuments(this.searchFilter(query, includeAliases));
    } catch (err) {
      return 0;
    }
  }
  
  async findByUsername(username: string): Promise<LeanUser | null> {
    try {
      const user = await UserMongoose.findOne({ username })
        .select({ password: 0 })
        .exec();

      if (!user) return null;

      return user.toObject({ getters: true, virtuals: true, versionKey: false }) as unknown as LeanUser;
    } catch (err) {
      return null;
    }
  }

  async findByRole(role: UserRole): Promise<LeanUser[]> {
    try {
      const users = await UserMongoose.find({ role: role }, { password: 0, apiKey: 0 }).exec();
      return users.map(user => user.toObject({ getters: true, virtuals: true, versionKey: false }) as unknown as LeanUser);
    } catch (err) {
      return [];
    }
  }

  async authenticate(username: string, password: string): Promise<LeanUser | null> {
    const user = await UserMongoose.findOne({ username }).exec();

    if (!user) return null;

    const isPasswordValid = await user.verifyPassword(password);

    if (!isPasswordValid) return null;

    const leanUser = toPlainObject<LeanUser>(user.toJSON());

    if (!leanUser.apiKey) {
      // If the user does not have an API key, we generate one
      const newApiKey = generateUserApiKey();
      await UserMongoose.updateOne({ username }, { apiKey: newApiKey });
      leanUser.apiKey = newApiKey;
      
      return leanUser;
    }

    return leanUser;
  }

  async findByApiKey(apiKey: string) {
    const user = await UserMongoose.findOne({ apiKey: apiKey });

    if (!user) return null;

    return toPlainObject<LeanUser>(user.toObject({ virtuals: true }));
  }

  async create(userData: any): Promise<LeanUser> {
    const user = await new UserMongoose(userData).save();
    const userObject = await this.findByUsername(user.username);

    return userObject!;
  }

  async update(username: string, userData: any) {
    const updatedUser = await UserMongoose.findOneAndUpdate({ username: username }, userData, {
      new: true,
      projection: { password: 0, apiKey: 0 },
    });

    if (!updatedUser) {
      throw new Error('INVALID DATA: User not found');
    }
    
    return toPlainObject<LeanUser>(updatedUser.toJSON());
  }

  async regenerateApiKey(username: string) {
    const updatedUser = await UserMongoose.findOneAndUpdate(
      { username: username },
      { apiKey: generateUserApiKey() },
      { new: true, projection: { password: 0 } }
    );

    if (!updatedUser) {
      throw new Error('INVALID DATA: User not found');
    }

    return toPlainObject<LeanUser>(updatedUser?.toJSON()).apiKey;
  }

  async destroy(username: string) {
    const result = await UserMongoose.deleteOne({ username: username });
    return result?.deletedCount === 1;
  }

  async changeRole(username: string, role: UserRole) {
    return this.update(username, { role });
  }
}

export default UserRepository;
