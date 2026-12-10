import "dotenv/config";
import { MongoClient, type Db } from "mongodb";

const globalForMongo = globalThis as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
  _mongoIndexesEnsured?: boolean;
};

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error("MONGODB_URI environment variable is not set");
  }
  return uri;
}

export async function getDb(): Promise<Db> {
  if (!globalForMongo._mongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10000,
    });
    globalForMongo._mongoClientPromise = client.connect().catch((err) => {
      globalForMongo._mongoClientPromise = undefined;
      throw err;
    });
  }

  const client = await globalForMongo._mongoClientPromise;
  const db = client.db();

  if (!globalForMongo._mongoIndexesEnsured) {
    await Promise.all([
      db
        .collection("users")
        .createIndex({ usernameLower: 1 }, { unique: true }),
      db.collection("timetables").createIndex({ slug: 1 }, { unique: true }),
      db.collection("timetables").createIndex({ ownerId: 1 }),
    ]);
    globalForMongo._mongoIndexesEnsured = true;
  }

  return db;
}
