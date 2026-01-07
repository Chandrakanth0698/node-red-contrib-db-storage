const DatabaseAdapter = require("./DatabaseAdapter");
const MongoDB = require("mongodb");
const MongoClient = MongoDB.MongoClient;

/**
 * MongoDB adapter for Node-RED storage
 *
 * Configuration:
 * @param {Object} config - Standardized adapter configuration
 * @param {string} config.url - MongoDB connection URL (e.g., 'mongodb://localhost:27017')
 * @param {string} config.database - Database name to use
 */
class MongoAdapter extends DatabaseAdapter {
  constructor(config) {
    super(config);
    // url and databaseName are set by parent class
    this.client = null;
    this.db = null;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      MongoClient.connect(
        this.url,
        { useUnifiedTopology: true },
        (err, client) => {
          if (err) {
            reject(err);
            return;
          }

          this.client = client;
          this.db = client.db(this.databaseName);
          resolve();
        },
      );
    });
  }

  async close() {
    if (this.client) {
      await this.client.close();
      this.client = null;
      this.db = null;
    }
  }

  /**
   * Replace $ keys with __dollar__ to avoid MongoDB restrictions
   */
  _escapeDollarKeys(obj) {
    if (obj === null || typeof obj !== "object") {
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map((item) => this._escapeDollarKeys(item));
    }

    const result = {};
    for (const key in obj) {
      const newKey = key === "$" ? "__dollar__" : key;
      result[newKey] = this._escapeDollarKeys(obj[key]);
    }
    return result;
  }

  /**
   * Restore __dollar__ back to $ keys
   */
  _restoreDollarKeys(obj) {
    if (obj === null || typeof obj !== "object") {
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map((item) => this._restoreDollarKeys(item));
    }

    const result = {};
    for (const key in obj) {
      const newKey = key === "__dollar__" ? "$" : key;
      result[newKey] = this._restoreDollarKeys(obj[key]);
    }
    return result;
  }

  async findAll(collectionName) {
    this.validateCollectionName(collectionName);
    return new Promise((resolve, reject) => {
      this.db
        .collection(collectionName)
        .find({})
        .toArray((err, documents) => {
          if (err) {
            reject(err);
            return;
          }

          if (documents == null) {
            resolve([]);
          } else {
            // Remove MongoDB _id field and restore $ keys
            resolve(
              documents.map((doc) => {
                const { _id, ...data } = doc;
                return this._restoreDollarKeys(data);
              }),
            );
          }
        });
    });
  }

  async saveAll(collectionName, objects) {
    this.validateCollectionName(collectionName);
    this.validateObjectArray(objects);
    await this._dropCollectionIfExists(collectionName);

    if (objects.length > 0) {
      // Escape $ keys to avoid MongoDB restrictions
      const escapedObjects = objects.map((obj) => this._escapeDollarKeys(obj));
      await this.db.collection(collectionName).insertMany(escapedObjects);
    }
  }

  async _dropCollectionIfExists(collectionName) {
    const collections = await this.db
      .listCollections({ name: collectionName })
      .toArray();

    if (collections.length > 0) {
      await this.db.collection(collectionName).drop();
    }
  }

  async findOneByPath(collectionName, path) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    return new Promise((resolve, reject) => {
      this.db
        .collection(collectionName)
        .findOne({ path: path }, (err, document) => {
          if (err) {
            reject(err);
            return;
          }

          if (document == null) {
            resolve({});
          } else if (document.body) {
            const body =
              typeof document.body === "string"
                ? JSON.parse(document.body)
                : document.body;
            resolve(this._restoreDollarKeys(body));
          } else {
            resolve({});
          }
        });
    });
  }

  async saveOrUpdateByPath(collectionName, path, meta, body) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    return new Promise((resolve, reject) => {
      const document = {
        path: path,
        meta: JSON.stringify(meta),
        body: JSON.stringify(body),
      };

      this.db
        .collection(collectionName)
        .replaceOne({ path: path }, document, { upsert: true }, (err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
    });
  }
}

module.exports = MongoAdapter;
