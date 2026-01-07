/**
 * Utility class for parsing database connection URLs
 * Extracts database names from various connection URL formats
 */
class UrlParser {
  /**
   * Extract database name from a connection URL based on database type
   * @param {string} dbType - The database type (postgres, mysql, sqlite, etc.)
   * @param {string} url - The connection URL
   * @returns {string|null} The extracted database name or null if not found
   */
  static extractDatabaseName(dbType, url) {
    if (!dbType || !url) {
      return null;
    }

    const dbTypeLower = dbType.toLowerCase();

    // PostgreSQL and MySQL: extract from connection URL
    // Format: postgresql://user:password@host:port/database or mysql://user:password@host:port/database
    if (this.isRelationalDatabase(dbTypeLower)) {
      return this.extractFromConnectionUrl(url);
    }

    // SQLite: use the filename as database name
    if (this.isSQLite(dbTypeLower)) {
      return this.extractFromSQLitePath(url);
    }

    // MongoDB: extract from connection URL
    if (this.isMongoDB(dbTypeLower)) {
      return this.extractFromConnectionUrl(url);
    }

    return null;
  }

  /**
   * Check if the database type is a relational database (PostgreSQL or MySQL)
   * @param {string} dbType - The database type in lowercase
   * @returns {boolean}
   */
  static isRelationalDatabase(dbType) {
    return ['postgres', 'postgresql', 'pg', 'mysql', 'mariadb'].includes(dbType);
  }

  /**
   * Check if the database type is SQLite
   * @param {string} dbType - The database type in lowercase
   * @returns {boolean}
   */
  static isSQLite(dbType) {
    return ['sqlite', 'sqlite3'].includes(dbType);
  }

  /**
   * Check if the database type is MongoDB
   * @param {string} dbType - The database type in lowercase
   * @returns {boolean}
   */
  static isMongoDB(dbType) {
    return ['mongodb', 'mongo'].includes(dbType);
  }

  /**
   * Extract database name from a standard connection URL
   * @param {string} url - The connection URL
   * @returns {string|null} The database name or null if not found
   */
  static extractFromConnectionUrl(url) {
    // Parse URL to extract path after host:port
    // Format: protocol://[user:pass@]host[:port]/database[?params]
    // We need to find the database name which is in the path after the authority

    // Remove protocol
    let remaining = url.replace(/^[a-zA-Z]+:\/\//, '');

    // Find the start of the path (first slash after host:port)
    const pathStart = remaining.indexOf('/');
    if (pathStart === -1) {
      return null; // No path, no database
    }

    // Extract path
    let path = remaining.substring(pathStart + 1);

    // Remove query parameters
    const queryStart = path.indexOf('?');
    if (queryStart !== -1) {
      path = path.substring(0, queryStart);
    }

    // The database name is what's left
    return path || null;
  }

  /**
   * Extract database name from SQLite file path
   * @param {string} url - The SQLite file path or URL
   * @returns {string} The database name (filename without extension)
   */
  static extractFromSQLitePath(url) {
    let filePath = url;

    // Remove URL prefixes
    if (filePath.startsWith('sqlite://')) {
      filePath = filePath.replace('sqlite://', '');
    } else if (filePath.startsWith('file://')) {
      filePath = filePath.replace('file://', '');
    }

    // Handle memory databases
    if (filePath === ':memory:') {
      return 'memory';
    }

    // Extract filename without extension as database name
    const fileName = filePath.split('/').pop();
    return fileName.replace(/\.[^/.]+$/, '') || 'sqlite';
  }

  /**
   * Normalize SQLite file path by removing URL prefixes
   * @param {string} url - The SQLite file path or URL
   * @returns {string} The normalized file path
   */
  static normalizeSQLitePath(url) {
    let filePath = url;

    if (filePath.startsWith('sqlite://')) {
      filePath = filePath.replace('sqlite://', '');
    } else if (filePath.startsWith('file://')) {
      filePath = filePath.replace('file://', '');
    }

    return filePath;
  }
}

module.exports = UrlParser;
