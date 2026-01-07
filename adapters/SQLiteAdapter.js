const DatabaseAdapter = require('./DatabaseAdapter');

/**
 * SQLite adapter for Node-RED storage
 *
 * Configuration:
 * @param {Object} config - Standardized adapter configuration
 * @param {string} config.url - SQLite database file path (e.g., '/path/to/database.db' or ':memory:')
 * @param {string} config.database - Database name (used for identification, not for SQLite file)
 */
class SQLiteAdapter extends DatabaseAdapter {
  constructor(config) {
    super(config);
    // url and databaseName are set by parent class
    this.db = null;
    this._sqlite = null;
  }

  async connect() {
    // Dynamically require better-sqlite3 to make it an optional dependency
    try {
      this._sqlite = require('better-sqlite3');
    } catch (err) {
      throw new Error('SQLite adapter requires the "better-sqlite3" package. Install it with: npm install better-sqlite3');
    }

    // Parse the URL to get the file path
    let dbPath = this.url;
    if (dbPath.startsWith('sqlite://')) {
      dbPath = dbPath.replace('sqlite://', '');
    } else if (dbPath.startsWith('file://')) {
      dbPath = dbPath.replace('file://', '');
    }

    this.db = new this._sqlite(dbPath);

    // Enable WAL mode for better concurrent performance
    this.db.pragma('journal_mode = WAL');

    // Create tables if they don't exist
    await this._initializeTables();
  }

  async close() {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  async _initializeTables() {
    // We'll create tables dynamically as needed
    // This is a helper to ensure the schema exists
  }

  async _ensureTable(tableName) {
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS "${tableName}" (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT UNIQUE,
        data TEXT NOT NULL,
        meta TEXT,
        body TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `;
    this.db.exec(createTableQuery);

    // Create index on path for faster lookups
    const createIndexQuery = `
      CREATE INDEX IF NOT EXISTS "${tableName}_path_idx" ON "${tableName}" (path)
    `;
    this.db.exec(createIndexQuery);
  }

  async findAll(collectionName) {
    this.validateCollectionName(collectionName);
    await this._ensureTable(collectionName);

    const query = `SELECT data FROM "${collectionName}"`;
    const rows = this.db.prepare(query).all();

    if (rows.length === 0) {
      return [];
    }

    return rows.map(row => JSON.parse(row.data));
  }

  async saveAll(collectionName, objects) {
    this.validateCollectionName(collectionName);
    this.validateObjectArray(objects);
    await this._ensureTable(collectionName);

    // Use a transaction for atomicity
    const transaction = this.db.transaction((objs) => {
      // Delete all existing data
      this.db.prepare(`DELETE FROM "${collectionName}"`).run();

      // Insert new data
      if (objs.length > 0) {
        const insert = this.db.prepare(
          `INSERT INTO "${collectionName}" (data) VALUES (?)`
        );
        for (const obj of objs) {
          insert.run(JSON.stringify(obj));
        }
      }
    });

    transaction(objects);
  }

  async findOneByPath(collectionName, path) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    await this._ensureTable(collectionName);

    const query = `SELECT body FROM "${collectionName}" WHERE path = ?`;
    const row = this.db.prepare(query).get(path);

    if (!row) {
      return {};
    }

    const body = row.body;
    if (body == null) {
      return {};
    }

    return JSON.parse(body);
  }

  async saveOrUpdateByPath(collectionName, path, meta, body) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    await this._ensureTable(collectionName);

    const data = { path, meta, body };

    const query = `
      INSERT INTO "${collectionName}" (path, meta, body, data, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(path) DO UPDATE SET
        meta = excluded.meta,
        body = excluded.body,
        data = excluded.data,
        updated_at = CURRENT_TIMESTAMP
    `;

    this.db.prepare(query).run(
      path,
      JSON.stringify(meta),
      JSON.stringify(body),
      JSON.stringify(data)
    );
  }
}

module.exports = SQLiteAdapter;
