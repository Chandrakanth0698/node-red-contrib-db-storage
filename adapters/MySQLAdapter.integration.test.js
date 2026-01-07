/**
 * Integration tests for MySQLAdapter
 *
 * These tests require a running MySQL instance.
 * Start one with: docker-compose up -d mysql
 *
 * Run with: npm run test:integration:mysql
 */

const MySQLAdapter = require('./MySQLAdapter');

// Skip tests if SKIP_INTEGRATION is set
const describeIntegration = process.env.SKIP_INTEGRATION ? describe.skip : describe;

describeIntegration('MySQLAdapter Integration Tests', () => {
  let adapter;
  const testConfig = {
    url: process.env.MYSQL_URL || 'mysql://nodered:nodered@localhost:3306/nodered_test',
    database: 'nodered_test'
  };

  beforeAll(async () => {
    adapter = new MySQLAdapter(testConfig);
    await adapter.connect();
  });

  afterAll(async () => {
    if (adapter && adapter.pool) {
      // Clean up all test tables
      const [tables] = await adapter.pool.query(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = DATABASE()
      `);

      for (const row of tables) {
        await adapter.pool.query(`DROP TABLE IF EXISTS \`${row.TABLE_NAME || row.table_name}\``);
      }

      await adapter.close();
    }
  });

  beforeEach(async () => {
    // Clean up tables before each test
    if (adapter && adapter.pool) {
      const [tables] = await adapter.pool.query(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = DATABASE()
      `);

      for (const row of tables) {
        await adapter.pool.query(`DROP TABLE IF EXISTS \`${row.TABLE_NAME || row.table_name}\``);
      }
    }
  });

  describe('connection', () => {
    it('should connect to MySQL successfully', async () => {
      expect(adapter.pool).toBeDefined();
    });

    it('should handle connection errors gracefully', async () => {
      const badAdapter = new MySQLAdapter({
        url: 'mysql://invalid:invalid@invalid-host:3306/test',
        database: 'test'
      });

      await expect(badAdapter.connect()).rejects.toThrow();
    });
  });

  describe('findAll', () => {
    it('should return empty array for new/empty table', async () => {
      const result = await adapter.findAll('test-empty');
      expect(result).toEqual([]);
    });

    it('should return all documents from table', async () => {
      const tableName = 'test-flows';

      // Ensure table exists
      await adapter._ensureTable(tableName);

      // Insert test documents
      const testDocs = [
        { id: 'flow1', name: 'Test Flow 1' },
        { id: 'flow2', name: 'Test Flow 2' },
        { id: 'flow3', name: 'Test Flow 3' }
      ];

      for (const doc of testDocs) {
        await adapter.pool.query(
          `INSERT INTO \`${tableName}\` (data) VALUES (?)`,
          [JSON.stringify(doc)]
        );
      }

      const result = await adapter.findAll(tableName);

      expect(result).toHaveLength(3);
      expect(result.map(d => d.id).sort()).toEqual(['flow1', 'flow2', 'flow3']);
    });
  });

  describe('saveAll', () => {
    it('should save documents to table', async () => {
      const tableName = 'test-flows';
      const testDocs = [
        { id: 'flow1', name: 'Test Flow 1' },
        { id: 'flow2', name: 'Test Flow 2' }
      ];

      await adapter.saveAll(tableName, testDocs);

      const [result] = await adapter.pool.query(`SELECT data FROM \`${tableName}\``);
      expect(result).toHaveLength(2);
      expect(result[0].data.id).toBe('flow1');
      expect(result[1].data.id).toBe('flow2');
    });

    it('should replace existing documents', async () => {
      const tableName = 'test-flows';

      // First save
      await adapter.saveAll(tableName, [
        { id: 'old1', name: 'Old Flow' }
      ]);

      // Second save should replace
      await adapter.saveAll(tableName, [
        { id: 'new1', name: 'New Flow 1' },
        { id: 'new2', name: 'New Flow 2' }
      ]);

      const [result] = await adapter.pool.query(`SELECT data FROM \`${tableName}\``);
      expect(result).toHaveLength(2);
      expect(result.map(r => r.data.id).sort()).toEqual(['new1', 'new2']);
    });

    it('should handle empty array', async () => {
      const tableName = 'test-flows';

      // Insert some data first
      await adapter.saveAll(tableName, [{ id: 'test' }]);

      // Save empty array
      await adapter.saveAll(tableName, []);

      const [result] = await adapter.pool.query(`SELECT data FROM \`${tableName}\``);
      expect(result).toHaveLength(0);
    });

    it('should use transactions correctly', async () => {
      const tableName = 'test-flows';
      const testDocs = [
        { id: 'flow1', name: 'Test Flow 1' },
        { id: 'flow2', name: 'Test Flow 2' }
      ];

      await adapter.saveAll(tableName, testDocs);

      // All documents should be there
      const result = await adapter.findAll(tableName);
      expect(result).toHaveLength(2);
    });
  });

  describe('findOneByPath', () => {
    it('should return empty object for non-existent path', async () => {
      const result = await adapter.findOneByPath('library', '/nonexistent');
      expect(result).toEqual({});
    });

    it('should find document by path and return body', async () => {
      const tableName = 'library';
      const meta = { type: 'function' };
      const body = { code: 'return msg;' };

      await adapter.saveOrUpdateByPath(tableName, '/functions/test', meta, body);

      const result = await adapter.findOneByPath(tableName, '/functions/test');
      expect(result).toEqual(body);
    });

    it('should handle document without body', async () => {
      const tableName = 'library';
      await adapter._ensureTable(tableName);

      await adapter.pool.query(
        `INSERT INTO \`${tableName}\` (path, data) VALUES (?, ?)`,
        ['/test', '{}']
      );

      const result = await adapter.findOneByPath(tableName, '/test');
      expect(result).toEqual({});
    });
  });

  describe('saveOrUpdateByPath', () => {
    it('should insert new document', async () => {
      const tableName = 'library';
      const meta = { type: 'function' };
      const body = { code: 'return msg;' };

      await adapter.saveOrUpdateByPath(tableName, '/functions/new', meta, body);

      const [result] = await adapter.pool.query(
        `SELECT * FROM \`${tableName}\` WHERE path = ?`,
        ['/functions/new']
      );
      expect(result).toHaveLength(1);
      expect(result[0].meta).toEqual(meta);
      expect(result[0].body).toEqual(body);
    });

    it('should update existing document', async () => {
      const tableName = 'library';

      // Insert initial document
      await adapter.saveOrUpdateByPath(tableName, '/functions/test',
        { type: 'function' },
        { code: 'old code' }
      );

      // Update it
      await adapter.saveOrUpdateByPath(tableName, '/functions/test',
        { type: 'function', updated: true },
        { code: 'new code' }
      );

      const [result] = await adapter.pool.query(`SELECT * FROM \`${tableName}\``);
      expect(result).toHaveLength(1);

      const body = await adapter.findOneByPath(tableName, '/functions/test');
      expect(body).toEqual({ code: 'new code' });
    });
  });

  describe('_ensureTable', () => {
    it('should create table with correct schema', async () => {
      const tableName = 'test-schema';
      await adapter._ensureTable(tableName);

      const [result] = await adapter.pool.query(`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_name = ? AND table_schema = DATABASE()
        ORDER BY ordinal_position
      `, [tableName]);

      const columns = result.map(r => r.COLUMN_NAME || r.column_name);
      expect(columns).toContain('id');
      expect(columns).toContain('path');
      expect(columns).toContain('data');
      expect(columns).toContain('meta');
      expect(columns).toContain('body');
      expect(columns).toContain('created_at');
      expect(columns).toContain('updated_at');
    });

    it('should be idempotent', async () => {
      const tableName = 'test-idempotent';

      // Call multiple times
      await adapter._ensureTable(tableName);
      await adapter._ensureTable(tableName);
      await adapter._ensureTable(tableName);

      // Should not throw and table should exist
      const [result] = await adapter.pool.query(
        `SELECT COUNT(*) as count FROM \`${tableName}\``
      );
      expect(result[0].count).toBe(0);
    });
  });

  describe('close', () => {
    it('should close connection', async () => {
      const tempAdapter = new MySQLAdapter(testConfig);
      await tempAdapter.connect();

      expect(tempAdapter.pool).toBeDefined();

      await tempAdapter.close();

      expect(tempAdapter.pool).toBeNull();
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
      const [result] = await adapter.pool.query('SELECT COUNT(*) as count FROM `library`');
      expect(parseInt(result[0].count)).toBe(10);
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

    it('should handle special characters in paths', async () => {
      const specialPaths = [
        '/path/with spaces',
        '/path/with-dashes',
        '/path/with_underscores',
        '/path/with.dots',
        '/path/with@special#chars'
      ];

      for (const path of specialPaths) {
        await adapter.saveOrUpdateByPath('library', path, {}, { test: path });
      }

      for (const path of specialPaths) {
        const result = await adapter.findOneByPath('library', path);
        expect(result.test).toBe(path);
      }
    });
  });
});
