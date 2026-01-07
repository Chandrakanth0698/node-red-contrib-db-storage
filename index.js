const constants = require("./constants");
const { AdapterFactory } = require("./adapters");
const { UrlParser } = require("./utils");

/**
 * Storage module for Node-RED with pluggable database backends.
 * Encapsulates adapter and settings state within the module closure.
 */
var storageModule = (function () {
  // Private state encapsulated in closure
  let _settings = null;
  let _adapter = null;
  let _collectionNames = null;

  /**
   * Parse configuration options and extract database connection details
   * @param {Object} options - Storage module options
   * @returns {Object} Parsed configuration with dbType, dbUrl, dbName
   */
  function parseConfiguration(options) {
    let dbType, dbUrl, dbName;

    if (options.type) {
      // New configuration format with explicit type
      dbType = options.type;
      dbUrl = options.url;
      dbName = options.database;
    } else if (options.mongoUrl) {
      // Legacy MongoDB configuration for backward compatibility
      dbType = "mongodb";
      dbUrl = options.mongoUrl;
      dbName = options.database;
    } else if (options.postgresUrl) {
      // PostgreSQL configuration
      dbType = "postgres";
      dbUrl = options.postgresUrl;
      dbName = options.database;
    } else {
      throw new Error(
        "Database URL is required. Provide 'url' with 'type', or 'mongoUrl'/'postgresUrl'",
      );
    }

    if (!dbUrl) {
      throw new Error("Database URL is required");
    }

    // Extract database name from URL if not provided
    if (!dbName) {
      dbName = UrlParser.extractDatabaseName(dbType, dbUrl);
    }

    // Standardized interface requires database name for all adapters
    if (!dbName) {
      throw new Error(
        "Database name is required. Provide 'database' in configuration or include it in the connection URL",
      );
    }

    return { dbType, dbUrl, dbName };
  }

  /**
   * Initialize collection names from configuration
   * @param {Object} options - Storage module options
   * @returns {Object} Collection names mapping
   */
  function initializeCollectionNames(options) {
    const collectionNames = Object.assign({}, constants.DefaultCollectionNames);
    if (options.collectionNames != null) {
      for (let name of Object.keys(options.collectionNames)) {
        collectionNames[name] = options.collectionNames[name];
      }
    }
    return collectionNames;
  }

  return {
    init: function (settings) {
      _settings = settings;

      // Validate required options
      if (_settings.storageModuleOptions == null) {
        throw new Error("storageModuleOptions is required");
      }

      const options = _settings.storageModuleOptions;

      // Parse configuration
      const { dbType, dbUrl, dbName } = parseConfiguration(options);

      // Set up collection names
      _collectionNames = initializeCollectionNames(options);

      // Create adapter
      _adapter = AdapterFactory.create(dbType, {
        url: dbUrl,
        database: dbName,
      });

      return _adapter.connect();
    },

    // Expose collection names for external access
    get collectionNames() {
      return _collectionNames;
    },

    getFlows: function () {
      return _adapter.findAll(_collectionNames.flows);
    },

    saveFlows: function (flows) {
      return _adapter.saveAll(_collectionNames.flows, flows);
    },

    getCredentials: function () {
      return _adapter.findAll(_collectionNames.credentials).then((result) => {
        // Convert array back to object format that Node-RED expects
        if (Array.isArray(result) && result.length > 0) {
          return result[0];
        }
        return {};
      });
    },

    saveCredentials: function (credentials) {
      // Node-RED passes credentials as an object, convert to array for storage
      const credentialsArray =
        credentials && Object.keys(credentials).length > 0 ? [credentials] : [];
      return _adapter.saveAll(_collectionNames.credentials, credentialsArray);
    },

    getSettings: function () {
      return _adapter.findAll(_collectionNames.settings).then((result) => {
        // Convert array back to object format that Node-RED expects
        if (Array.isArray(result) && result.length > 0) {
          return result[0];
        }
        return {};
      });
    },

    saveSettings: function (settings) {
      // Node-RED passes settings as an object, convert to array for storage
      const settingsArray =
        settings && Object.keys(settings).length > 0 ? [settings] : [];
      return _adapter.saveAll(_collectionNames.settings, settingsArray);
    },

    getSessions: function () {
      return _adapter.findAll(_collectionNames.sessions).then((result) => {
        // Convert array back to object format that Node-RED expects
        if (Array.isArray(result) && result.length > 0) {
          return result[0];
        }
        return {};
      });
    },

    saveSessions: function (sessions) {
      // Node-RED passes sessions as an object, convert to array for storage
      const sessionsArray =
        sessions && Object.keys(sessions).length > 0 ? [sessions] : [];
      return _adapter.saveAll(_collectionNames.sessions, sessionsArray);
    },

    getLibraryEntry: function (type, path) {
      return _adapter.findOneByPath(type, path);
    },

    saveLibraryEntry: function (type, path, meta, body) {
      return _adapter.saveOrUpdateByPath(type, path, meta, body);
    },

    close: function () {
      if (_adapter) {
        return _adapter.close();
      }
      return Promise.resolve();
    },
  };
})();

module.exports = storageModule;
