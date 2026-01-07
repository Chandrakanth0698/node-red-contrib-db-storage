/**
 * Base DatabaseAdapter class that defines the interface for all database adapters.
 * All database-specific adapters must extend this class and implement all methods.
 *
 * Standardized Configuration Interface:
 * @typedef {Object} AdapterConfig
 * @property {string} url - Required: Database connection URL
 * @property {string} database - Required: Database name
 *
 * All adapters must accept this standardized configuration format.
 */
class DatabaseAdapter {
  constructor(config) {
    if (new.target === DatabaseAdapter) {
      throw new Error('DatabaseAdapter is an abstract class and cannot be instantiated directly');
    }
    this.validateConfig(config);
    this.config = config;
    this.url = config.url;
    this.databaseName = config.database;
  }

  /**
   * Validate the configuration object
   * @param {AdapterConfig} config - The configuration object
   * @throws {Error} If required fields are missing
   */
  validateConfig(config) {
    if (!config) {
      throw new Error('Configuration is required');
    }
    if (!config.url) {
      throw new Error('Database URL (config.url) is required');
    }
    if (!config.database) {
      throw new Error('Database name (config.database) is required');
    }
  }

  /**
   * Validate collection/table name to prevent SQL injection
   * @param {string} collectionName - The collection/table name
   * @throws {Error} If name is invalid
   */
  validateCollectionName(collectionName) {
    if (!collectionName || typeof collectionName !== 'string') {
      throw new Error('Collection name must be a non-empty string');
    }
    // Only allow alphanumeric, hyphens, and underscores
    if (!/^[a-zA-Z0-9_-]+$/.test(collectionName)) {
      throw new Error('Collection name contains invalid characters. Only alphanumeric, hyphens, and underscores are allowed');
    }
  }

  /**
   * Validate objects array
   * @param {Array} objects - Array of objects to validate
   * @throws {Error} If not a valid array
   */
  validateObjectArray(objects) {
    if (!Array.isArray(objects)) {
      throw new Error('Objects must be an array');
    }
  }

  /**
   * Validate path parameter
   * @param {string} path - The path to validate
   * @throws {Error} If path is invalid
   */
  validatePath(path) {
    if (!path || typeof path !== 'string') {
      throw new Error('Path must be a non-empty string');
    }
  }

  /**
   * Connect to the database
   * @returns {Promise<void>}
   */
  async connect() {
    throw new Error('Method connect() must be implemented');
  }

  /**
   * Close the database connection
   * @returns {Promise<void>}
   */
  async close() {
    throw new Error('Method close() must be implemented');
  }

  /**
   * Find all documents/rows in a collection/table
   * @param {string} collectionName - The collection/table name
   * @returns {Promise<Array>} Array of documents/rows
   */
  async findAll(collectionName) {
    throw new Error('Method findAll() must be implemented');
  }

  /**
   * Save all objects to a collection/table (replaces existing data)
   * @param {string} collectionName - The collection/table name
   * @param {Array} objects - Array of objects to save
   * @returns {Promise<void>}
   */
  async saveAll(collectionName, objects) {
    throw new Error('Method saveAll() must be implemented');
  }

  /**
   * Find a single document/row by path
   * @param {string} collectionName - The collection/table name
   * @param {string} path - The path to search for
   * @returns {Promise<Object>} The document body or empty object
   */
  async findOneByPath(collectionName, path) {
    throw new Error('Method findOneByPath() must be implemented');
  }

  /**
   * Save or update a document/row by path (upsert)
   * @param {string} collectionName - The collection/table name
   * @param {string} path - The path identifier
   * @param {Object} meta - Metadata object
   * @param {*} body - The body content
   * @returns {Promise<void>}
   */
  async saveOrUpdateByPath(collectionName, path, meta, body) {
    throw new Error('Method saveOrUpdateByPath() must be implemented');
  }
}

module.exports = DatabaseAdapter;
