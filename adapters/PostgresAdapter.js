const DatabaseAdapter = require('./DatabaseAdapter');

/**
 * PostgreSQL adapter for Node-RED storage
 *
 * Configuration:
 * @param {Object} config - Standardized adapter configuration
 * @param {string} config.url - PostgreSQL connection URL (e.g., 'postgresql://user:password@localhost:5432/dbname')
 * @param {string} config.database - Database name (should match the database in the URL)
 */
class PostgresAdapter extends DatabaseAdapter {
  constructor(config) {
    super(config);
    // url and databaseName are set by parent class
    this.connectionString = this.url;
    this.pool = null;
    this._pg = null;
  }

  async connect() {
    // Dynamically require pg to make it an optional dependency
    try {
      this._pg = require('pg');
    } catch (err) {
      throw new Error('PostgreSQL adapter requires the "pg" package. Install it with: npm install pg');
    }

    this.pool = new this._pg.Pool({
      connectionString: this.connectionString
    });

    // Test the connection
    const client = await this.pool.connect();
    client.release();

    // Create tables if they don't exist
    await this._initializeTables();
  }

  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }

  async _initializeTables() {
    // We'll create tables dynamically as needed
    // This is a helper to ensure the schema exists
  }

  async _ensureTable(tableName) {
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS "${tableName}" (
        id SERIAL PRIMARY KEY,
        path VARCHAR(512) UNIQUE,
        data JSONB NOT NULL,
        meta JSONB,
        body JSONB,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `;
    await this.pool.query(createTableQuery);

    // Create index on path for faster lookups
    const createIndexQuery = `
      CREATE INDEX IF NOT EXISTS "${tableName}_path_idx" ON "${tableName}" (path)
    `;
    await this.pool.query(createIndexQuery);
  }

  async findAll(collectionName) {
    this.validateCollectionName(collectionName);
    await this._ensureTable(collectionName);

    const query = `SELECT data FROM "${collectionName}"`;
    const result = await this.pool.query(query);

    if (result.rows.length === 0) {
      return [];
    }

    return result.rows.map(row => row.data);
  }

  async saveAll(collectionName, objects) {
    this.validateCollectionName(collectionName);
    this.validateObjectArray(objects);
    await this._ensureTable(collectionName);

    // Start a transaction
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      // Delete all existing data
      await client.query(`DELETE FROM "${collectionName}"`);

      // Insert new data
      if (objects.length > 0) {
        for (const obj of objects) {
          await client.query(
            `INSERT INTO "${collectionName}" (data) VALUES ($1)`,
            [JSON.stringify(obj)]
          );
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async findOneByPath(collectionName, path) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    await this._ensureTable(collectionName);

    const query = `SELECT body FROM "${collectionName}" WHERE path = $1`;
    const result = await this.pool.query(query, [path]);

    if (result.rows.length === 0) {
      return {};
    }

    const body = result.rows[0].body;
    if (body == null) {
      return {};
    }

    return body;
  }

  async saveOrUpdateByPath(collectionName, path, meta, body) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    await this._ensureTable(collectionName);

    const query = `
      INSERT INTO "${collectionName}" (path, meta, body, data, updated_at)
      VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
      ON CONFLICT (path)
      DO UPDATE SET
        meta = EXCLUDED.meta,
        body = EXCLUDED.body,
        data = EXCLUDED.data,
        updated_at = CURRENT_TIMESTAMP
    `;

    const data = { path, meta, body };

    await this.pool.query(query, [
      path,
      JSON.stringify(meta),
      JSON.stringify(body),
      JSON.stringify(data)
    ]);
  }
}

module.exports = PostgresAdapter;
