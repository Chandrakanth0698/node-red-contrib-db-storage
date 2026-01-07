const AdapterFactory = require('./AdapterFactory');
const MongoAdapter = require('./MongoAdapter');
const PostgresAdapter = require('./PostgresAdapter');
const MySQLAdapter = require('./MySQLAdapter');
const SQLiteAdapter = require('./SQLiteAdapter');

describe('AdapterFactory', () => {
  describe('create', () => {
    it('should create MongoAdapter for "mongodb" type', () => {
      const adapter = AdapterFactory.create('mongodb', {
        url: 'mongodb://localhost:27017',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(MongoAdapter);
    });

    it('should create MongoAdapter for "mongo" type', () => {
      const adapter = AdapterFactory.create('mongo', {
        url: 'mongodb://localhost:27017',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(MongoAdapter);
    });

    it('should create PostgresAdapter for "postgres" type', () => {
      const adapter = AdapterFactory.create('postgres', {
        url: 'postgresql://localhost:5432/testdb',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(PostgresAdapter);
    });

    it('should create PostgresAdapter for "postgresql" type', () => {
      const adapter = AdapterFactory.create('postgresql', {
        url: 'postgresql://localhost:5432/testdb',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(PostgresAdapter);
    });

    it('should create PostgresAdapter for "pg" type', () => {
      const adapter = AdapterFactory.create('pg', {
        url: 'postgresql://localhost:5432/testdb',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(PostgresAdapter);
    });

    it('should create MySQLAdapter for "mysql" type', () => {
      const adapter = AdapterFactory.create('mysql', {
        url: 'mysql://localhost:3306/testdb',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(MySQLAdapter);
    });

    it('should create MySQLAdapter for "mariadb" type', () => {
      const adapter = AdapterFactory.create('mariadb', {
        url: 'mysql://localhost:3306/testdb',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(MySQLAdapter);
    });

    it('should create SQLiteAdapter for "sqlite" type', () => {
      const adapter = AdapterFactory.create('sqlite', {
        url: '/path/to/testdb.db',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(SQLiteAdapter);
    });

    it('should create SQLiteAdapter for "sqlite3" type', () => {
      const adapter = AdapterFactory.create('sqlite3', {
        url: '/path/to/testdb.db',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(SQLiteAdapter);
    });

    it('should be case insensitive', () => {
      const adapter = AdapterFactory.create('MONGODB', {
        url: 'mongodb://localhost:27017',
        database: 'testdb'
      });

      expect(adapter).toBeInstanceOf(MongoAdapter);
    });

    it('should throw error for unsupported database type', () => {
      expect(() => {
        AdapterFactory.create('redis', { url: 'redis://localhost', database: 'testdb' });
      }).toThrow('Unsupported database type: redis');
    });
  });

  describe('getSupportedTypes', () => {
    it('should return list of supported database types', () => {
      const types = AdapterFactory.getSupportedTypes();

      expect(types).toContain('mongodb');
      expect(types).toContain('postgres');
      expect(types).toContain('mysql');
      expect(types).toContain('sqlite');
    });
  });

  describe('registry functionality', () => {
    // Create a mock adapter class for testing
    class MockAdapter {
      constructor(config) {
        this.config = config;
      }
    }

    afterEach(() => {
      // Clean up any registered test adapters
      AdapterFactory.unregister('testdb');
      AdapterFactory.unregister('testdb2');
    });

    describe('register', () => {
      it('should register a new adapter type', () => {
        AdapterFactory.register('testdb', MockAdapter);

        expect(AdapterFactory.isRegistered('testdb')).toBe(true);
      });

      it('should register multiple aliases for the same adapter', () => {
        AdapterFactory.register(['testdb', 'testdb2'], MockAdapter);

        expect(AdapterFactory.isRegistered('testdb')).toBe(true);
        expect(AdapterFactory.isRegistered('testdb2')).toBe(true);
      });

      it('should create instances from registered adapter', () => {
        AdapterFactory.register('testdb', MockAdapter);

        const adapter = AdapterFactory.create('testdb', {
          url: 'test://localhost',
          database: 'test'
        });

        expect(adapter).toBeInstanceOf(MockAdapter);
        expect(adapter.config.database).toBe('test');
      });

      it('should be case insensitive when registering', () => {
        AdapterFactory.register('TestDB', MockAdapter);

        expect(AdapterFactory.isRegistered('testdb')).toBe(true);
        expect(AdapterFactory.isRegistered('TESTDB')).toBe(true);
      });
    });

    describe('unregister', () => {
      it('should unregister an adapter type', () => {
        AdapterFactory.register('testdb', MockAdapter);
        expect(AdapterFactory.isRegistered('testdb')).toBe(true);

        AdapterFactory.unregister('testdb');
        expect(AdapterFactory.isRegistered('testdb')).toBe(false);
      });

      it('should not throw when unregistering non-existent type', () => {
        expect(() => {
          AdapterFactory.unregister('nonexistent');
        }).not.toThrow();
      });
    });

    describe('isRegistered', () => {
      it('should return true for registered types', () => {
        expect(AdapterFactory.isRegistered('mongodb')).toBe(true);
        expect(AdapterFactory.isRegistered('postgres')).toBe(true);
      });

      it('should return false for unregistered types', () => {
        expect(AdapterFactory.isRegistered('nonexistent')).toBe(false);
      });

      it('should be case insensitive', () => {
        expect(AdapterFactory.isRegistered('MONGODB')).toBe(true);
        expect(AdapterFactory.isRegistered('PostgreSQL')).toBe(true);
      });
    });
  });
});
