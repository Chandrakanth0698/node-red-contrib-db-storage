const UrlParser = require('../utils/UrlParser');

describe('UrlParser', () => {
  describe('extractDatabaseName', () => {
    describe('PostgreSQL URLs', () => {
      test('should extract database name from standard URL', () => {
        const url = 'postgresql://user:password@localhost:5432/mydb';
        expect(UrlParser.extractDatabaseName('postgres', url)).toBe('mydb');
      });

      test('should extract database name from URL with query parameters', () => {
        const url = 'postgresql://user:password@localhost:5432/mydb?sslmode=require';
        expect(UrlParser.extractDatabaseName('postgres', url)).toBe('mydb');
      });

      test('should work with pg type alias', () => {
        const url = 'postgresql://user:password@localhost:5432/testdb';
        expect(UrlParser.extractDatabaseName('pg', url)).toBe('testdb');
      });

      test('should work with postgresql type', () => {
        const url = 'postgresql://user:password@localhost:5432/proddb';
        expect(UrlParser.extractDatabaseName('postgresql', url)).toBe('proddb');
      });
    });

    describe('MySQL URLs', () => {
      test('should extract database name from standard URL', () => {
        const url = 'mysql://user:password@localhost:3306/mydb';
        expect(UrlParser.extractDatabaseName('mysql', url)).toBe('mydb');
      });

      test('should extract database name from URL with query parameters', () => {
        const url = 'mysql://user:password@localhost:3306/mydb?charset=utf8mb4';
        expect(UrlParser.extractDatabaseName('mysql', url)).toBe('mydb');
      });

      test('should work with mariadb type alias', () => {
        const url = 'mysql://user:password@localhost:3306/mariatest';
        expect(UrlParser.extractDatabaseName('mariadb', url)).toBe('mariatest');
      });
    });

    describe('SQLite paths', () => {
      test('should extract database name from file path', () => {
        const url = '/path/to/database.db';
        expect(UrlParser.extractDatabaseName('sqlite', url)).toBe('database');
      });

      test('should extract database name from sqlite:// URL', () => {
        const url = 'sqlite:///path/to/mydata.sqlite';
        expect(UrlParser.extractDatabaseName('sqlite', url)).toBe('mydata');
      });

      test('should extract database name from file:// URL', () => {
        const url = 'file:///path/to/storage.db';
        expect(UrlParser.extractDatabaseName('sqlite', url)).toBe('storage');
      });

      test('should handle :memory: database', () => {
        const url = ':memory:';
        expect(UrlParser.extractDatabaseName('sqlite', url)).toBe('memory');
      });

      test('should work with sqlite3 type alias', () => {
        const url = '/tmp/test.db';
        expect(UrlParser.extractDatabaseName('sqlite3', url)).toBe('test');
      });

      test('should return default name for root file', () => {
        const url = '.db';
        expect(UrlParser.extractDatabaseName('sqlite', url)).toBe('sqlite');
      });
    });

    describe('MongoDB URLs', () => {
      test('should extract database name from standard URL', () => {
        const url = 'mongodb://localhost:27017/nodered';
        expect(UrlParser.extractDatabaseName('mongodb', url)).toBe('nodered');
      });

      test('should extract database name from URL with auth', () => {
        const url = 'mongodb://user:pass@localhost:27017/mydb';
        expect(UrlParser.extractDatabaseName('mongodb', url)).toBe('mydb');
      });

      test('should work with mongo type alias', () => {
        const url = 'mongodb://localhost:27017/testdb';
        expect(UrlParser.extractDatabaseName('mongo', url)).toBe('testdb');
      });
    });

    describe('edge cases', () => {
      test('should return null for null dbType', () => {
        expect(UrlParser.extractDatabaseName(null, 'http://localhost')).toBeNull();
      });

      test('should return null for null url', () => {
        expect(UrlParser.extractDatabaseName('postgres', null)).toBeNull();
      });

      test('should return null for unknown database type', () => {
        expect(UrlParser.extractDatabaseName('unknown', 'http://localhost/db')).toBeNull();
      });

      test('should return null for URL without database name', () => {
        expect(UrlParser.extractDatabaseName('postgres', 'postgresql://localhost:5432/')).toBeNull();
      });
    });
  });

  describe('isRelationalDatabase', () => {
    test('should return true for postgres', () => {
      expect(UrlParser.isRelationalDatabase('postgres')).toBe(true);
    });

    test('should return true for postgresql', () => {
      expect(UrlParser.isRelationalDatabase('postgresql')).toBe(true);
    });

    test('should return true for pg', () => {
      expect(UrlParser.isRelationalDatabase('pg')).toBe(true);
    });

    test('should return true for mysql', () => {
      expect(UrlParser.isRelationalDatabase('mysql')).toBe(true);
    });

    test('should return true for mariadb', () => {
      expect(UrlParser.isRelationalDatabase('mariadb')).toBe(true);
    });

    test('should return false for mongodb', () => {
      expect(UrlParser.isRelationalDatabase('mongodb')).toBe(false);
    });

    test('should return false for sqlite', () => {
      expect(UrlParser.isRelationalDatabase('sqlite')).toBe(false);
    });
  });

  describe('isSQLite', () => {
    test('should return true for sqlite', () => {
      expect(UrlParser.isSQLite('sqlite')).toBe(true);
    });

    test('should return true for sqlite3', () => {
      expect(UrlParser.isSQLite('sqlite3')).toBe(true);
    });

    test('should return false for other types', () => {
      expect(UrlParser.isSQLite('postgres')).toBe(false);
      expect(UrlParser.isSQLite('mysql')).toBe(false);
    });
  });

  describe('isMongoDB', () => {
    test('should return true for mongodb', () => {
      expect(UrlParser.isMongoDB('mongodb')).toBe(true);
    });

    test('should return true for mongo', () => {
      expect(UrlParser.isMongoDB('mongo')).toBe(true);
    });

    test('should return false for other types', () => {
      expect(UrlParser.isMongoDB('postgres')).toBe(false);
      expect(UrlParser.isMongoDB('mysql')).toBe(false);
    });
  });

  describe('extractFromConnectionUrl', () => {
    test('should extract database name', () => {
      expect(UrlParser.extractFromConnectionUrl('postgresql://localhost:5432/mydb')).toBe('mydb');
    });

    test('should handle query parameters', () => {
      expect(UrlParser.extractFromConnectionUrl('mysql://localhost:3306/db?ssl=true')).toBe('db');
    });

    test('should return null for missing database', () => {
      expect(UrlParser.extractFromConnectionUrl('postgresql://localhost:5432/')).toBeNull();
    });
  });

  describe('extractFromSQLitePath', () => {
    test('should extract filename without extension', () => {
      expect(UrlParser.extractFromSQLitePath('/path/to/data.db')).toBe('data');
    });

    test('should handle sqlite:// prefix', () => {
      expect(UrlParser.extractFromSQLitePath('sqlite:///path/to/test.sqlite')).toBe('test');
    });

    test('should handle file:// prefix', () => {
      expect(UrlParser.extractFromSQLitePath('file:///path/to/storage.db')).toBe('storage');
    });

    test('should handle :memory:', () => {
      expect(UrlParser.extractFromSQLitePath(':memory:')).toBe('memory');
    });
  });

  describe('normalizeSQLitePath', () => {
    test('should remove sqlite:// prefix', () => {
      expect(UrlParser.normalizeSQLitePath('sqlite:///path/to/db.sqlite')).toBe('/path/to/db.sqlite');
    });

    test('should remove file:// prefix', () => {
      expect(UrlParser.normalizeSQLitePath('file:///path/to/db.db')).toBe('/path/to/db.db');
    });

    test('should return path unchanged if no prefix', () => {
      expect(UrlParser.normalizeSQLitePath('/path/to/db.db')).toBe('/path/to/db.db');
    });

    test('should handle :memory:', () => {
      expect(UrlParser.normalizeSQLitePath(':memory:')).toBe(':memory:');
    });
  });
});
