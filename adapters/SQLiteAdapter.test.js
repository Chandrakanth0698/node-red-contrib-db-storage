// Mock the better-sqlite3 module
jest.mock('better-sqlite3', () => {
  const mockStatement = {
    run: jest.fn(),
    get: jest.fn(),
    all: jest.fn().mockReturnValue([])
  };

  const mockDb = {
    exec: jest.fn(),
    prepare: jest.fn().mockReturnValue(mockStatement),
    pragma: jest.fn(),
    close: jest.fn(),
    transaction: jest.fn((fn) => {
      return (...args) => fn(...args);
    })
  };

  return jest.fn(() => mockDb);
}, { virtual: true });

const SQLiteAdapter = require('./SQLiteAdapter');

describe('SQLiteAdapter', () => {
  let adapter;
  let mockDb;

  beforeEach(() => {
    jest.clearAllMocks();

    adapter = new SQLiteAdapter({
      url: '/path/to/testdb.db',
      database: 'testdb'
    });

    const Database = require('better-sqlite3');
    mockDb = new Database();
  });

  describe('constructor', () => {
    it('should initialize with config', () => {
      expect(adapter.url).toBe('/path/to/testdb.db');
      expect(adapter.databaseName).toBe('testdb');
      expect(adapter.db).toBeNull();
    });
  });

  describe('connect', () => {
    it('should connect to SQLite successfully', async () => {
      await adapter.connect();

      expect(adapter.db).not.toBeNull();
      expect(adapter.db.pragma).toHaveBeenCalledWith('journal_mode = WAL');
    });

    it('should handle sqlite:// URL prefix', async () => {
      const adapterWithPrefix = new SQLiteAdapter({
        url: 'sqlite:///path/to/testdb.db',
        database: 'testdb'
      });

      await adapterWithPrefix.connect();
      expect(adapterWithPrefix.db).not.toBeNull();
    });

    it('should handle file:// URL prefix', async () => {
      const adapterWithPrefix = new SQLiteAdapter({
        url: 'file:///path/to/testdb.db',
        database: 'testdb'
      });

      await adapterWithPrefix.connect();
      expect(adapterWithPrefix.db).not.toBeNull();
    });
  });

  describe('close', () => {
    it('should close the database connection', async () => {
      await adapter.connect();
      await adapter.close();

      expect(adapter.db).toBeNull();
    });

    it('should handle close when not connected', async () => {
      await expect(adapter.close()).resolves.not.toThrow();
    });
  });

  describe('findAll', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should return all rows from table', async () => {
      const mockData = [
        { data: JSON.stringify({ id: 1, name: 'doc1' }) },
        { data: JSON.stringify({ id: 2, name: 'doc2' }) }
      ];

      adapter.db.prepare.mockReturnValue({
        all: jest.fn().mockReturnValue(mockData),
        run: jest.fn(),
        get: jest.fn()
      });

      const result = await adapter.findAll('test-table');
      expect(result).toEqual([{ id: 1, name: 'doc1' }, { id: 2, name: 'doc2' }]);
    });

    it('should return empty array when no rows found', async () => {
      adapter.db.prepare.mockReturnValue({
        all: jest.fn().mockReturnValue([]),
        run: jest.fn(),
        get: jest.fn()
      });

      const result = await adapter.findAll('test-table');
      expect(result).toEqual([]);
    });
  });

  describe('saveAll', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should save all objects to table in a transaction', async () => {
      const mockRun = jest.fn();
      adapter.db.prepare.mockReturnValue({
        run: mockRun,
        all: jest.fn().mockReturnValue([]),
        get: jest.fn()
      });

      const objects = [{ id: 1 }, { id: 2 }];
      await adapter.saveAll('test-table', objects);

      // Should have called run for DELETE and two INSERTs
      expect(mockRun).toHaveBeenCalled();
    });

    it('should handle empty objects array', async () => {
      const mockRun = jest.fn();
      adapter.db.prepare.mockReturnValue({
        run: mockRun,
        all: jest.fn().mockReturnValue([]),
        get: jest.fn()
      });

      await adapter.saveAll('test-table', []);

      // Should only call DELETE
      expect(mockRun).toHaveBeenCalled();
    });
  });

  describe('findOneByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should find row by path and return body', async () => {
      const mockBody = { key: 'value' };

      adapter.db.prepare.mockReturnValue({
        get: jest.fn().mockReturnValue({ body: JSON.stringify(mockBody) }),
        run: jest.fn(),
        all: jest.fn().mockReturnValue([])
      });

      const result = await adapter.findOneByPath('test-table', '/test/path');
      expect(result).toEqual(mockBody);
    });

    it('should return empty object when row not found', async () => {
      adapter.db.prepare.mockReturnValue({
        get: jest.fn().mockReturnValue(null),
        run: jest.fn(),
        all: jest.fn().mockReturnValue([])
      });

      const result = await adapter.findOneByPath('test-table', '/nonexistent');
      expect(result).toEqual({});
    });

    it('should return empty object when body is null', async () => {
      adapter.db.prepare.mockReturnValue({
        get: jest.fn().mockReturnValue({ body: null }),
        run: jest.fn(),
        all: jest.fn().mockReturnValue([])
      });

      const result = await adapter.findOneByPath('test-table', '/test/path');
      expect(result).toEqual({});
    });
  });

  describe('saveOrUpdateByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should upsert row with path, meta and body', async () => {
      const mockRun = jest.fn();
      adapter.db.prepare.mockReturnValue({
        run: mockRun,
        get: jest.fn(),
        all: jest.fn().mockReturnValue([])
      });

      await adapter.saveOrUpdateByPath(
        'test-table',
        '/test/path',
        { type: 'test' },
        { content: 'data' }
      );

      expect(mockRun).toHaveBeenCalledWith(
        '/test/path',
        expect.any(String), // meta JSON
        expect.any(String), // body JSON
        expect.any(String)  // data JSON
      );
    });
  });
});
