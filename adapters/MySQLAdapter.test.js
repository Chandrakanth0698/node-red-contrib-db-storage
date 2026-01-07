// Mock the mysql2/promise module
jest.mock('mysql2/promise', () => {
  const mockConnection = {
    query: jest.fn().mockResolvedValue([[]]),
    beginTransaction: jest.fn().mockResolvedValue(),
    commit: jest.fn().mockResolvedValue(),
    rollback: jest.fn().mockResolvedValue(),
    release: jest.fn()
  };

  const mockPool = {
    getConnection: jest.fn().mockResolvedValue(mockConnection),
    query: jest.fn().mockResolvedValue([[]]),
    end: jest.fn().mockResolvedValue()
  };

  return {
    createPool: jest.fn(() => mockPool)
  };
}, { virtual: true });

const MySQLAdapter = require('./MySQLAdapter');

describe('MySQLAdapter', () => {
  let adapter;
  let mockPool;

  beforeEach(() => {
    jest.clearAllMocks();

    adapter = new MySQLAdapter({
      url: 'mysql://localhost:3306/testdb',
      database: 'testdb'
    });

    const mysql = require('mysql2/promise');
    mockPool = mysql.createPool();
  });

  describe('constructor', () => {
    it('should initialize with config', () => {
      expect(adapter.url).toBe('mysql://localhost:3306/testdb');
      expect(adapter.databaseName).toBe('testdb');
      expect(adapter.pool).toBeNull();
    });
  });

  describe('connect', () => {
    it('should connect to MySQL successfully', async () => {
      await adapter.connect();

      expect(adapter.pool).not.toBeNull();
      expect(adapter.pool.getConnection).toHaveBeenCalled();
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
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]) // CREATE INDEX
        .mockResolvedValueOnce([mockData]); // SELECT

      const result = await adapter.findAll('test-table');
      expect(result).toEqual([{ id: 1, name: 'doc1' }, { id: 2, name: 'doc2' }]);
    });

    it('should return empty array when no rows found', async () => {
      adapter.pool.query
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]) // CREATE INDEX
        .mockResolvedValueOnce([[]]); // SELECT

      const result = await adapter.findAll('test-table');
      expect(result).toEqual([]);
    });
  });

  describe('saveAll', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should save all objects to table in a transaction', async () => {
      const mockConnection = {
        query: jest.fn().mockResolvedValue([[]]),
        beginTransaction: jest.fn().mockResolvedValue(),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };

      adapter.pool.getConnection.mockResolvedValue(mockConnection);
      adapter.pool.query
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]); // CREATE INDEX

      const objects = [{ id: 1 }, { id: 2 }];
      await adapter.saveAll('test-table', objects);

      expect(mockConnection.beginTransaction).toHaveBeenCalled();
      expect(mockConnection.commit).toHaveBeenCalled();
      expect(mockConnection.release).toHaveBeenCalled();
    });

    it('should rollback on error', async () => {
      const mockConnection = {
        query: jest.fn()
          .mockResolvedValueOnce([[]]) // BEGIN (implicit)
          .mockRejectedValueOnce(new Error('Delete failed')), // DELETE
        beginTransaction: jest.fn().mockResolvedValue(),
        commit: jest.fn().mockResolvedValue(),
        rollback: jest.fn().mockResolvedValue(),
        release: jest.fn()
      };

      adapter.pool.getConnection.mockResolvedValue(mockConnection);
      adapter.pool.query
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]); // CREATE INDEX

      await expect(adapter.saveAll('test-table', [{ id: 1 }])).rejects.toThrow('Delete failed');
      expect(mockConnection.rollback).toHaveBeenCalled();
      expect(mockConnection.release).toHaveBeenCalled();
    });
  });

  describe('findOneByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should find row by path and return body', async () => {
      const mockBody = { key: 'value' };

      adapter.pool.query
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]) // CREATE INDEX
        .mockResolvedValueOnce([[{ body: mockBody }]]); // SELECT

      const result = await adapter.findOneByPath('test-table', '/test/path');
      expect(result).toEqual(mockBody);
    });

    it('should return empty object when row not found', async () => {
      adapter.pool.query
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]) // CREATE INDEX
        .mockResolvedValueOnce([[]]); // SELECT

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
        .mockResolvedValueOnce([[]]) // CREATE TABLE
        .mockResolvedValueOnce([[]]) // CREATE INDEX
        .mockResolvedValueOnce([[]]); // INSERT ... ON DUPLICATE KEY UPDATE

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
