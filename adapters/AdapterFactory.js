const MongoAdapter = require('./MongoAdapter');
const PostgresAdapter = require('./PostgresAdapter');
const MySQLAdapter = require('./MySQLAdapter');
const SQLiteAdapter = require('./SQLiteAdapter');

/**
 * Factory for creating database adapters using a registry pattern.
 * Follows Open/Closed Principle - open for extension, closed for modification.
 *
 * All adapters use a standardized configuration interface:
 * @typedef {Object} AdapterConfig
 * @property {string} url - Required: Database connection URL
 * @property {string} database - Required: Database name
 */
class AdapterFactory {
  // Private registry for adapter types
  static #registry = new Map();

  /**
   * Register a new adapter type
   * @param {string|Array<string>} types - The type name(s) to register (e.g., 'mongodb' or ['mongodb', 'mongo'])
   * @param {Function} AdapterClass - The adapter class constructor
   */
  static register(types, AdapterClass) {
    const typeArray = Array.isArray(types) ? types : [types];
    for (const type of typeArray) {
      this.#registry.set(type.toLowerCase(), AdapterClass);
    }
  }

  /**
   * Unregister an adapter type
   * @param {string} type - The type name to unregister
   */
  static unregister(type) {
    this.#registry.delete(type.toLowerCase());
  }

  /**
   * Create a database adapter based on the type
   * @param {string} type - The database type ('mongodb', 'postgres', 'mysql', 'sqlite')
   * @param {AdapterConfig} config - Standardized configuration for the adapter
   * @returns {DatabaseAdapter} The database adapter instance
   */
  static create(type, config) {
    const AdapterClass = this.#registry.get(type.toLowerCase());

    if (!AdapterClass) {
      const supportedTypes = this.getSupportedTypes().join(', ');
      throw new Error(`Unsupported database type: ${type}. Supported types: ${supportedTypes}`);
    }

    return new AdapterClass(config);
  }

  /**
   * Check if an adapter type is registered
   * @param {string} type - The type name to check
   * @returns {boolean} True if the type is registered
   */
  static isRegistered(type) {
    return this.#registry.has(type.toLowerCase());
  }

  /**
   * Get list of supported database types
   * @returns {Array<string>} List of supported database types
   */
  static getSupportedTypes() {
    return [...new Set(this.#registry.keys())];
  }

  /**
   * Clear all registered adapters (useful for testing)
   */
  static clearRegistry() {
    this.#registry.clear();
  }
}

// Register built-in adapters
AdapterFactory.register(['mongodb', 'mongo'], MongoAdapter);
AdapterFactory.register(['postgresql', 'postgres', 'pg'], PostgresAdapter);
AdapterFactory.register(['mysql', 'mariadb'], MySQLAdapter);
AdapterFactory.register(['sqlite', 'sqlite3'], SQLiteAdapter);

module.exports = AdapterFactory;
