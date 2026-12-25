import { MongoClient, ObjectId } from 'mongodb';
import { seedBooks } from './seed.js';

const DUPLICATE_KEY = 11000;

// Un livre stocke les exemplaires disponibles et la liste des emprunts qui en
// retiennent un (`holds`). Le total est toujours available + holds.length.
export function toBook({ _id, holds, ...doc }) {
  return { id: _id.toString(), ...doc, total: doc.available + holds.length };
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function connect(config, logger) {
  const client = new MongoClient(config.mongoUrl, { serverSelectionTimeoutMS: 3000 });
  try {
    await client.connect();
    const books = client.db(config.mongoDb).collection('books');
    await books.createIndex({ isbn: 1 }, { unique: true });
    if (config.seed && (await books.countDocuments()) === 0) {
      // ordered: false + index unique : sans risque si plusieurs réplicas démarrent ensemble
      await books
        .insertMany(seedBooks.map((b) => ({ ...b })), { ordered: false })
        .catch((err) => { if (err.code !== DUPLICATE_KEY) throw err; });
      logger.info('catalogue de démonstration chargé');
    }
    return repository(client, books, config);
  } catch (err) {
    await client.close();
    throw err;
  }
}

function repository(client, books, config) {
  return {
    ping: () => client.db(config.mongoDb).command({ ping: 1 }),
    close: () => client.close(),

    async list({ q, genre }) {
      const filter = {};
      if (genre) filter.genre = genre;
      if (q) {
        const match = { $regex: escapeRegex(q), $options: 'i' };
        filter.$or = [{ title: match }, { author: match }, { isbn: match }];
      }
      return (await books.find(filter).sort({ title: 1 }).limit(200).toArray()).map(toBook);
    },

    async get(id) {
      const doc = await books.findOne({ _id: new ObjectId(id) });
      return doc && toBook(doc);
    },

    async create({ total, ...book }) {
      try {
        const doc = { ...book, available: total, holds: [] };
        const { insertedId } = await books.insertOne(doc);
        return toBook({ ...doc, _id: insertedId });
      } catch (err) {
        if (err.code === DUPLICATE_KEY) return null;
        throw err;
      }
    },

    // Renvoie 'updated' | 'missing' | 'conflict' | 'duplicate'
    async update(id, { total, ...book }) {
      const _id = new ObjectId(id);
      const current = await books.findOne({ _id });
      if (!current) return 'missing';
      const held = current.holds.length;
      if (total < held) return 'conflict';
      try {
        // Le filtre garantit qu'aucun emprunt n'a eu lieu depuis la lecture.
        const { matchedCount } = await books.updateOne(
          { _id, available: current.available, holds: { $size: held } },
          { $set: { ...book, available: total - held } },
        );
        return matchedCount ? 'updated' : 'conflict';
      } catch (err) {
        if (err.code === DUPLICATE_KEY) return 'duplicate';
        throw err;
      }
    },

    async remove(id) {
      const _id = new ObjectId(id);
      const { deletedCount } = await books.deleteOne({ _id, holds: { $size: 0 } });
      if (deletedCount) return 'deleted';
      return (await books.findOne({ _id })) ? 'conflict' : 'missing';
    },

    // Réservation atomique et idempotente : rejouer le même loanId ne retire pas
    // un deuxième exemplaire.
    async reserve(id, loanId) {
      const _id = new ObjectId(id);
      await books.updateOne(
        { _id, available: { $gt: 0 }, holds: { $ne: loanId } },
        { $inc: { available: -1 }, $push: { holds: loanId } },
      );
      const doc = await books.findOne({ _id });
      if (!doc) return { status: 'missing' };
      return doc.holds.includes(loanId)
        ? { status: 'reserved', book: toBook(doc) }
        : { status: 'unavailable' };
    },

    async release(id, loanId) {
      await books.updateOne(
        { _id: new ObjectId(id), holds: loanId },
        { $inc: { available: 1 }, $pull: { holds: loanId } },
      );
    },
  };
}
