/**
 * Integration tests for MongoAdapter
 *
 * These tests require a running MongoDB instance.
 * Start one with: docker-compose up -d mongodb
 *
 * Run with: npm run test:integration:mongo
 */

const MongoAdapter = require('./MongoAdapter');

// Skip tests if SKIP_INTEGRATION is set
const describeIntegration = process.env.SKIP_INTEGRATION ? describe.skip : describe;

describeIntegration('MongoAdapter Integration Tests', () => {
  let adapter;
  const testConfig = {
    url: process.env.MONGO_URL || 'mongodb://localhost:27017',
    database: process.env.MONGO_DATABASE || 'nodered_integration_test'
  };

  beforeAll(async () => {
    adapter = new MongoAdapter(testConfig);
    await adapter.connect();
  });

  afterAll(async () => {
    if (adapter) {
      // Clean up test database
      if (adapter.db) {
        await adapter.db.dropDatabase();
      }
      await adapter.close();
    }
  });

  beforeEach(async () => {
    // Clean up collections before each test
    if (adapter.db) {
      const collections = await adapter.db.listCollections().toArray();
      for (const collection of collections) {
        await adapter.db.collection(collection.name).drop();
      }
    }
  });

  describe('connection', () => {
    it('should connect to MongoDB successfully', async () => {
      expect(adapter.client).toBeDefined();
      expect(adapter.db).toBeDefined();
    });

    it('should handle connection errors gracefully', async () => {
      const badAdapter = new MongoAdapter({
        url: 'mongodb://invalid-host:27017',
        database: 'test'
      });

      await expect(badAdapter.connect()).rejects.toThrow();
    });
  });

  describe('findAll', () => {
    it('should return empty array for non-existent collection', async () => {
      const result = await adapter.findAll('nonexistent-collection');
      expect(result).toEqual([]);
    });

    it('should return all documents from collection', async () => {
      const collectionName = 'test-flows';
      const testDocs = [
        { id: 'flow1', name: 'Test Flow 1' },
        { id: 'flow2', name: 'Test Flow 2' },
        { id: 'flow3', name: 'Test Flow 3' }
      ];

      // Insert test documents
      await adapter.db.collection(collectionName).insertMany(testDocs);

      const result = await adapter.findAll(collectionName);

      expect(result).toHaveLength(3);
      expect(result.map(d => d.id)).toEqual(['flow1', 'flow2', 'flow3']);
    });
  });

  describe('saveAll', () => {
    it('should save documents to collection', async () => {
      const collectionName = 'test-flows';
      const testDocs = [
        { id: 'flow1', name: 'Test Flow 1' },
        { id: 'flow2', name: 'Test Flow 2' }
      ];

      await adapter.saveAll(collectionName, testDocs);

      const result = await adapter.db.collection(collectionName).find({}).toArray();
      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('flow1');
      expect(result[1].id).toBe('flow2');
    });

    it('should replace existing documents', async () => {
      const collectionName = 'test-flows';

      // First save
      await adapter.saveAll(collectionName, [
        { id: 'old1', name: 'Old Flow' }
      ]);

      // Second save should replace
      await adapter.saveAll(collectionName, [
        { id: 'new1', name: 'New Flow 1' },
        { id: 'new2', name: 'New Flow 2' }
      ]);

      const result = await adapter.db.collection(collectionName).find({}).toArray();
      expect(result).toHaveLength(2);
      expect(result.map(d => d.id)).toEqual(['new1', 'new2']);
    });

    it('should handle empty array', async () => {
      const collectionName = 'test-flows';

      // Insert some data first
      await adapter.db.collection(collectionName).insertOne({ id: 'test' });

      // Save empty array
      await adapter.saveAll(collectionName, []);

      const result = await adapter.db.collection(collectionName).find({}).toArray();
      expect(result).toHaveLength(0);
    });
  });

  describe('findOneByPath', () => {
    it('should return empty object for non-existent path', async () => {
      const result = await adapter.findOneByPath('library', '/nonexistent');
      expect(result).toEqual({});
    });

    it('should find document by path and return body', async () => {
      const collectionName = 'library';
      const testDoc = {
        path: '/functions/test',
        meta: JSON.stringify({ type: 'function' }),
        body: JSON.stringify({ code: 'return msg;' })
      };

      await adapter.db.collection(collectionName).insertOne(testDoc);

      const result = await adapter.findOneByPath(collectionName, '/functions/test');
      expect(result).toEqual({ code: 'return msg;' });
    });

    it('should handle document without body', async () => {
      const collectionName = 'library';
      await adapter.db.collection(collectionName).insertOne({
        path: '/test',
        meta: '{}'
      });

      const result = await adapter.findOneByPath(collectionName, '/test');
      expect(result).toEqual({});
    });
  });

  describe('saveOrUpdateByPath', () => {
    it('should insert new document', async () => {
      const collectionName = 'library';
      const meta = { type: 'function' };
      const body = { code: 'return msg;' };

      await adapter.saveOrUpdateByPath(collectionName, '/functions/new', meta, body);

      const result = await adapter.db.collection(collectionName).findOne({ path: '/functions/new' });
      expect(result).toBeDefined();
      expect(JSON.parse(result.meta)).toEqual(meta);
      expect(JSON.parse(result.body)).toEqual(body);
    });

    it('should update existing document', async () => {
      const collectionName = 'library';

      // Insert initial document
      await adapter.saveOrUpdateByPath(collectionName, '/functions/test',
        { type: 'function' },
        { code: 'old code' }
      );

      // Update it
      await adapter.saveOrUpdateByPath(collectionName, '/functions/test',
        { type: 'function', updated: true },
        { code: 'new code' }
      );

      const docs = await adapter.db.collection(collectionName).find({}).toArray();
      expect(docs).toHaveLength(1);

      const result = await adapter.findOneByPath(collectionName, '/functions/test');
      expect(result).toEqual({ code: 'new code' });
    });
  });

  describe('close', () => {
    it('should close connection', async () => {
      const tempAdapter = new MongoAdapter(testConfig);
      await tempAdapter.connect();

      expect(tempAdapter.client).toBeDefined();

      await tempAdapter.close();

      expect(tempAdapter.client).toBeNull();
      expect(tempAdapter.db).toBeNull();
    });
  });

  describe('complex scenarios', () => {
    it('should handle full workflow: save flows, credentials, settings, sessions', async () => {
      // Save flows
      const flows = [
        { id: 'flow1', type: 'tab', label: 'Flow 1' },
        { id: 'node1', type: 'inject', z: 'flow1' }
      ];
      await adapter.saveAll('nodered-flows', flows);

      // Save credentials
      const credentials = { node1: { apiKey: 'secret' } };
      await adapter.saveAll('nodered-credentials', [credentials]);

      // Save settings
      const settings = { editor: { view: 'grid' } };
      await adapter.saveAll('nodered-settings', [settings]);

      // Save sessions
      const sessions = { user1: { token: 'abc123' } };
      await adapter.saveAll('nodered-sessions', [sessions]);

      // Verify all data
      const savedFlows = await adapter.findAll('nodered-flows');
      const savedCreds = await adapter.findAll('nodered-credentials');
      const savedSettings = await adapter.findAll('nodered-settings');
      const savedSessions = await adapter.findAll('nodered-sessions');

      expect(savedFlows).toHaveLength(2);
      expect(savedCreds).toHaveLength(1);
      expect(savedSettings).toHaveLength(1);
      expect(savedSessions).toHaveLength(1);
    });

    it('should handle concurrent operations', async () => {
      const promises = [];

      for (let i = 0; i < 10; i++) {
        promises.push(
          adapter.saveOrUpdateByPath('library', `/func/${i}`, { index: i }, { code: `code ${i}` })
        );
      }

      await Promise.all(promises);

      // Verify all were saved
      const docs = await adapter.db.collection('library').find({}).toArray();
      expect(docs).toHaveLength(10);
    });

    it('should handle large documents', async () => {
      const largeFlow = {
        id: 'large-flow',
        nodes: Array(100).fill(null).map((_, i) => ({
          id: `node-${i}`,
          type: 'function',
          func: 'x'.repeat(1000) // 1KB per node
        }))
      };

      await adapter.saveAll('test-large', [largeFlow]);

      const result = await adapter.findAll('test-large');
      expect(result).toHaveLength(1);
      expect(result[0].nodes).toHaveLength(100);
    });
  });
});
