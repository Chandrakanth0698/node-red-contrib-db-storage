const PostgresAdapter = require('./PostgresAdapter');

// Mock the pg module
jest.mock('pg', () => {
  const mockClient = {
    query: jest.fn().mockResolvedValue({ rows: [] }),
    release: jest.fn()
  };

  const mockPool = {
    connect: jest.fn().mockResolvedValue(mockClient),
    query: jest.fn().mockResolvedValue({ rows: [] }),
    end: jest.fn().mockResolvedValue()
  };

  return {
    Pool: jest.fn(() => mockPool)
  };
});

describe('PostgresAdapter', () => {
  let adapter;
  let mockPool;

  beforeEach(() => {
    jest.clearAllMocks();

    adapter = new PostgresAdapter({
      url: 'postgresql://localhost:5432/testdb',
      database: 'testdb'
    });

    const pg = require('pg');
    mockPool = new pg.Pool();
  });

  describe('constructor', () => {
    it('should initialize with config', () => {
      expect(adapter.connectionString).toBe('postgresql://localhost:5432/testdb');
      expect(adapter.url).toBe('postgresql://localhost:5432/testdb');
      expect(adapter.databaseName).toBe('testdb');
      expect(adapter.pool).toBeNull();
    });
  });

  describe('connect', () => {
    it('should connect to PostgreSQL successfully', async () => {
      await adapter.connect();

      expect(adapter.pool).not.toBeNull();
      expect(adapter.pool.connect).toHaveBeenCalled();
    });
  });

  describe('close', () => {
    it('should close the connection pool', async () => {
      await adapter.connect();
      await adapter.close();

      expect(adapter.pool).toBeNull();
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
        { data: { id: 1, name: 'doc1' } },
        { data: { id: 2, name: 'doc2' } }
      ];

      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }) // CREATE INDEX
        .mockResolvedValueOnce({ rows: mockData }); // SELECT

      const result = await adapter.findAll('test-table');
      expect(result).toEqual([{ id: 1, name: 'doc1' }, { id: 2, name: 'doc2' }]);
    });

    it('should return empty array when no rows found', async () => {
      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }) // CREATE INDEX
        .mockResolvedValueOnce({ rows: [] }); // SELECT

      const result = await adapter.findAll('test-table');
      expect(result).toEqual([]);
    });
  });

  describe('saveAll', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should save all objects to table in a transaction', async () => {
      const mockClient = {
        query: jest.fn().mockResolvedValue({ rows: [] }),
        release: jest.fn()
      };

      adapter.pool.connect.mockResolvedValue(mockClient);
      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }); // CREATE INDEX

      const objects = [{ id: 1 }, { id: 2 }];
      await adapter.saveAll('test-table', objects);

      expect(mockClient.query).toHaveBeenCalledWith('BEGIN');
      expect(mockClient.query).toHaveBeenCalledWith('COMMIT');
      expect(mockClient.release).toHaveBeenCalled();
    });

    it('should rollback on error', async () => {
      const mockClient = {
        query: jest.fn()
          .mockResolvedValueOnce() // BEGIN
          .mockRejectedValueOnce(new Error('Delete failed')), // DELETE
        release: jest.fn()
      };

      adapter.pool.connect.mockResolvedValue(mockClient);
      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }); // CREATE INDEX

      await expect(adapter.saveAll('test-table', [{ id: 1 }])).rejects.toThrow('Delete failed');
      expect(mockClient.query).toHaveBeenCalledWith('ROLLBACK');
      expect(mockClient.release).toHaveBeenCalled();
    });
  });

  describe('findOneByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should find row by path and return body', async () => {
      const mockBody = { key: 'value' };

      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }) // CREATE INDEX
        .mockResolvedValueOnce({ rows: [{ body: mockBody }] }); // SELECT

      const result = await adapter.findOneByPath('test-table', '/test/path');
      expect(result).toEqual(mockBody);
    });

    it('should return empty object when row not found', async () => {
      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }) // CREATE INDEX
        .mockResolvedValueOnce({ rows: [] }); // SELECT

      const result = await adapter.findOneByPath('test-table', '/nonexistent');
      expect(result).toEqual({});
    });
  });

  describe('saveOrUpdateByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should upsert row with path, meta and body', async () => {
      adapter.pool.query
        .mockResolvedValueOnce({ rows: [] }) // CREATE TABLE
        .mockResolvedValueOnce({ rows: [] }) // CREATE INDEX
        .mockResolvedValueOnce({ rows: [] }); // INSERT ... ON CONFLICT

      await adapter.saveOrUpdateByPath(
        'test-table',
        '/test/path',
        { type: 'test' },
        { content: 'data' }
      );

      expect(adapter.pool.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO'),
        expect.arrayContaining(['/test/path'])
      );
    });
  });
});
