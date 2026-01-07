const MongoAdapter = require('./MongoAdapter');

// Mock the MongoDB module
jest.mock('mongodb', () => {
  const mockCollection = {
    find: jest.fn(),
    findOne: jest.fn(),
    insertMany: jest.fn(),
    replaceOne: jest.fn(),
    drop: jest.fn()
  };

  const mockDb = {
    collection: jest.fn(() => mockCollection),
    listCollections: jest.fn()
  };

  const mockClient = {
    db: jest.fn(() => mockDb),
    close: jest.fn().mockResolvedValue()
  };

  return {
    MongoClient: {
      connect: jest.fn((url, options, callback) => callback(null, mockClient))
    }
  };
});

describe('MongoAdapter', () => {
  let adapter;

  beforeEach(() => {
    jest.clearAllMocks();
    adapter = new MongoAdapter({
      url: 'mongodb://localhost:27017',
      database: 'testdb'
    });
  });

  describe('constructor', () => {
    it('should initialize with config', () => {
      expect(adapter.url).toBe('mongodb://localhost:27017');
      expect(adapter.databaseName).toBe('testdb');
      expect(adapter.db).toBeNull();
      expect(adapter.client).toBeNull();
    });
  });

  describe('connect', () => {
    it('should connect to MongoDB successfully', async () => {
      await adapter.connect();

      const MongoDB = require('mongodb');
      expect(MongoDB.MongoClient.connect).toHaveBeenCalledWith(
        'mongodb://localhost:27017',
        { useUnifiedTopology: true },
        expect.any(Function)
      );
      expect(adapter.client).not.toBeNull();
      expect(adapter.db).not.toBeNull();
    });

    it('should reject on connection error', async () => {
      const MongoDB = require('mongodb');
      MongoDB.MongoClient.connect.mockImplementationOnce((url, options, callback) => {
        callback(new Error('Connection failed'), null);
      });

      const newAdapter = new MongoAdapter({
        url: 'mongodb://localhost:27017',
        database: 'testdb'
      });

      await expect(newAdapter.connect()).rejects.toThrow('Connection failed');
    });
  });

  describe('close', () => {
    it('should close the connection', async () => {
      await adapter.connect();
      await adapter.close();

      expect(adapter.client).toBeNull();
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

    it('should return all documents from collection', async () => {
      const mockDocs = [{ id: 1, name: 'doc1' }, { id: 2, name: 'doc2' }];

      adapter.db.collection.mockReturnValue({
        find: jest.fn().mockReturnValue({
          toArray: jest.fn((callback) => callback(null, mockDocs))
        })
      });

      const result = await adapter.findAll('test-collection');
      expect(result).toEqual(mockDocs);
      expect(adapter.db.collection).toHaveBeenCalledWith('test-collection');
    });

    it('should return empty array when no documents found', async () => {
      adapter.db.collection.mockReturnValue({
        find: jest.fn().mockReturnValue({
          toArray: jest.fn((callback) => callback(null, null))
        })
      });

      const result = await adapter.findAll('test-collection');
      expect(result).toEqual([]);
    });

    it('should reject on error', async () => {
      adapter.db.collection.mockReturnValue({
        find: jest.fn().mockReturnValue({
          toArray: jest.fn((callback) => callback(new Error('Find failed'), null))
        })
      });

      await expect(adapter.findAll('test-collection')).rejects.toThrow('Find failed');
    });
  });

  describe('saveAll', () => {
    beforeEach(async () => {
      await adapter.connect();

      adapter.db.listCollections = jest.fn().mockReturnValue({
        toArray: jest.fn().mockResolvedValue([])
      });
    });

    it('should save all objects to collection', async () => {
      const mockInsertMany = jest.fn().mockResolvedValue({ insertedCount: 2 });
      adapter.db.collection.mockReturnValue({
        insertMany: mockInsertMany,
        drop: jest.fn().mockResolvedValue(true)
      });

      const objects = [{ id: 1 }, { id: 2 }];
      await adapter.saveAll('test-collection', objects);

      expect(mockInsertMany).toHaveBeenCalledWith(objects);
    });

    it('should not insert when objects array is empty', async () => {
      const mockInsertMany = jest.fn();
      adapter.db.collection.mockReturnValue({
        insertMany: mockInsertMany,
        drop: jest.fn().mockResolvedValue(true)
      });

      await adapter.saveAll('test-collection', []);

      expect(mockInsertMany).not.toHaveBeenCalled();
    });
  });

  describe('findOneByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should find document by path and return body', async () => {
      const mockDoc = {
        path: '/test/path',
        body: '{"key": "value"}'
      };

      adapter.db.collection.mockReturnValue({
        findOne: jest.fn((query, callback) => callback(null, mockDoc))
      });

      const result = await adapter.findOneByPath('test-collection', '/test/path');
      expect(result).toEqual({ key: 'value' });
    });

    it('should return body object directly if not a string', async () => {
      const mockDoc = {
        path: '/test/path',
        body: { key: 'value' }
      };

      adapter.db.collection.mockReturnValue({
        findOne: jest.fn((query, callback) => callback(null, mockDoc))
      });

      const result = await adapter.findOneByPath('test-collection', '/test/path');
      expect(result).toEqual({ key: 'value' });
    });

    it('should return empty object when document not found', async () => {
      adapter.db.collection.mockReturnValue({
        findOne: jest.fn((query, callback) => callback(null, null))
      });

      const result = await adapter.findOneByPath('test-collection', '/nonexistent');
      expect(result).toEqual({});
    });
  });

  describe('saveOrUpdateByPath', () => {
    beforeEach(async () => {
      await adapter.connect();
    });

    it('should upsert document with path, meta and body', async () => {
      const mockReplaceOne = jest.fn((query, doc, options, callback) => {
        callback(null, { modifiedCount: 1 });
      });

      adapter.db.collection.mockReturnValue({
        replaceOne: mockReplaceOne
      });

      await adapter.saveOrUpdateByPath(
        'test-collection',
        '/test/path',
        { type: 'test' },
        { content: 'data' }
      );

      expect(mockReplaceOne).toHaveBeenCalledWith(
        { path: '/test/path' },
        {
          path: '/test/path',
          meta: JSON.stringify({ type: 'test' }),
          body: JSON.stringify({ content: 'data' })
        },
        { upsert: true },
        expect.any(Function)
      );
    });
  });
});
