const DatabaseAdapter = require("./DatabaseAdapter");

/**
 * MySQL/MariaDB adapter for Node-RED storage
 *
 * Configuration:
 * @param {Object} config - Standardized adapter configuration
 * @param {string} config.url - MySQL connection URL (e.g., 'mysql://user:password@localhost:3306/dbname')
 * @param {string} config.database - Database name to use
 */
class MySQLAdapter extends DatabaseAdapter {
  constructor(config) {
    super(config);
    // url and databaseName are set by parent class
    this.pool = null;
    this._mysql = null;
  }

  async connect() {
    // Dynamically require mysql2 to make it an optional dependency
    try {
      this._mysql = require("mysql2/promise");
    } catch (err) {
      throw new Error(
        'MySQL adapter requires the "mysql2" package. Install it with: npm install mysql2',
      );
    }

    this.pool = this._mysql.createPool(this.url);

    // Test the connection
    const connection = await this.pool.getConnection();
    connection.release();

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
      CREATE TABLE IF NOT EXISTS \`${tableName}\` (
        id INT AUTO_INCREMENT PRIMARY KEY,
        path VARCHAR(512) UNIQUE,
        data JSON NOT NULL,
        meta JSON,
        body JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      )
    `;
    await this.pool.query(createTableQuery);

    // Create index on path for faster lookups (MySQL doesn't support IF NOT EXISTS for indexes)
    const createIndexQuery = `
      CREATE INDEX \`${tableName}_path_idx\` ON \`${tableName}\` (path)
    `;
    try {
      await this.pool.query(createIndexQuery);
    } catch (err) {
      // Index might already exist, ignore error
      if (!err.message.includes("Duplicate key name")) {
        throw err;
      }
    }
  }

  async findAll(collectionName) {
    this.validateCollectionName(collectionName);
    await this._ensureTable(collectionName);

    const query = `SELECT data FROM \`${collectionName}\``;
    const [rows] = await this.pool.query(query);

    if (rows.length === 0) {
      return [];
    }

    return rows.map((row) => row.data);
  }

  async saveAll(collectionName, objects) {
    this.validateCollectionName(collectionName);
    this.validateObjectArray(objects);
    await this._ensureTable(collectionName);

    // Start a transaction
    const connection = await this.pool.getConnection();

    try {
      await connection.beginTransaction();

      // Delete all existing data
      await connection.query(`DELETE FROM \`${collectionName}\``);

      // Insert new data
      if (objects.length > 0) {
        for (const obj of objects) {
          await connection.query(
            `INSERT INTO \`${collectionName}\` (data) VALUES (?)`,
            [JSON.stringify(obj)],
          );
        }
      }

      await connection.commit();
    } catch (err) {
      await connection.rollback();
      throw err;
    } finally {
      connection.release();
    }
  }

  async findOneByPath(collectionName, path) {
    this.validateCollectionName(collectionName);
    this.validatePath(path);
    await this._ensureTable(collectionName);

    const query = `SELECT body FROM \`${collectionName}\` WHERE path = ?`;
    const [rows] = await this.pool.query(query, [path]);

    if (rows.length === 0) {
      return {};
    }

    const body = rows[0].body;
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
      INSERT INTO \`${collectionName}\` (path, meta, body, data, updated_at)
      VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON DUPLICATE KEY UPDATE
        meta = VALUES(meta),
        body = VALUES(body),
        data = VALUES(data),
        updated_at = CURRENT_TIMESTAMP
    `;

    const data = { path, meta, body };

    await this.pool.query(query, [
      path,
      JSON.stringify(meta),
      JSON.stringify(body),
      JSON.stringify(data),
    ]);
  }
}

module.exports = MySQLAdapter;
