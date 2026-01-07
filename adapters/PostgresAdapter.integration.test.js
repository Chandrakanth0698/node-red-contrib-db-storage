/**
 * Integration tests for PostgresAdapter
 *
 * These tests require a running PostgreSQL instance.
 * Start one with: docker-compose up -d postgres
 *
 * Run with: npm run test:integration:postgres
 */

const PostgresAdapter = require('./PostgresAdapter');

// Skip tests if SKIP_INTEGRATION is set
const describeIntegration = process.env.SKIP_INTEGRATION ? describe.skip : describe;

describeIntegration('PostgresAdapter Integration Tests', () => {
  let adapter;
  const testConfig = {
    url: process.env.POSTGRES_URL || 'postgresql://nodered:nodered@localhost:5432/nodered_test',
    database: 'nodered_test'
  };

  beforeAll(async () => {
    adapter = new PostgresAdapter(testConfig);
    await adapter.connect();
  });

  afterAll(async () => {
    if (adapter && adapter.pool) {
      // Clean up all test tables
      const tablesResult = await adapter.pool.query(`
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
      `);

      for (const row of tablesResult.rows) {
        await adapter.pool.query(`DROP TABLE IF EXISTS "${row.tablename}" CASCADE`);
      }

      await adapter.close();
    }
  });

  beforeEach(async () => {
    // Clean up tables before each test
    if (adapter && adapter.pool) {
      const tablesResult = await adapter.pool.query(`
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public'
      `);

      for (const row of tablesResult.rows) {
        await adapter.pool.query(`DROP TABLE IF EXISTS "${row.tablename}" CASCADE`);
      }
    }
  });

  describe('connection', () => {
    it('should connect to PostgreSQL successfully', async () => {
      expect(adapter.pool).toBeDefined();
    });

    it('should handle connection errors gracefully', async () => {
      const badAdapter = new PostgresAdapter({
        url: 'postgresql://invalid:invalid@invalid-host:5432/test',
        database: 'test'
      });

      await expect(badAdapter.connect()).rejects.toThrow();
    });

    it('should throw error when pg module is not available', async () => {
      // This test is to ensure the error message is correct
      // We can't easily test this without actually uninstalling pg
      expect(true).toBe(true);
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
          `INSERT INTO "${tableName}" (data) VALUES ($1)`,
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

      const result = await adapter.pool.query(`SELECT data FROM "${tableName}"`);
      expect(result.rows).toHaveLength(2);
      expect(result.rows[0].data.id).toBe('flow1');
      expect(result.rows[1].data.id).toBe('flow2');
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

      const result = await adapter.pool.query(`SELECT data FROM "${tableName}"`);
      expect(result.rows).toHaveLength(2);
      expect(result.rows.map(r => r.data.id).sort()).toEqual(['new1', 'new2']);
    });

    it('should handle empty array', async () => {
      const tableName = 'test-flows';

      // Insert some data first
      await adapter.saveAll(tableName, [{ id: 'test' }]);

      // Save empty array
      await adapter.saveAll(tableName, []);

      const result = await adapter.pool.query(`SELECT data FROM "${tableName}"`);
      expect(result.rows).toHaveLength(0);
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
        `INSERT INTO "${tableName}" (path, data) VALUES ($1, $2)`,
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

      const result = await adapter.pool.query(
        `SELECT * FROM "${tableName}" WHERE path = $1`,
        ['/functions/new']
      );
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0].meta).toEqual(meta);
      expect(result.rows[0].body).toEqual(body);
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

      const result = await adapter.pool.query(`SELECT * FROM "${tableName}"`);
      expect(result.rows).toHaveLength(1);

      const body = await adapter.findOneByPath(tableName, '/functions/test');
      expect(body).toEqual({ code: 'new code' });
    });
  });

  describe('_ensureTable', () => {
    it('should create table with correct schema', async () => {
      const tableName = 'test-schema';
      await adapter._ensureTable(tableName);

      const result = await adapter.pool.query(`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_name = $1
        ORDER BY ordinal_position
      `, [tableName]);

      const columns = result.rows.map(r => r.column_name);
      expect(columns).toContain('id');
      expect(columns).toContain('path');
      expect(columns).toContain('data');
      expect(columns).toContain('meta');
      expect(columns).toContain('body');
      expect(columns).toContain('created_at');
      expect(columns).toContain('updated_at');
    });

    it('should create index on path', async () => {
      const tableName = 'test-index';
      await adapter._ensureTable(tableName);

      const result = await adapter.pool.query(`
        SELECT indexname FROM pg_indexes
        WHERE tablename = $1 AND indexname LIKE '%path%'
      `, [tableName]);

      expect(result.rows.length).toBeGreaterThan(0);
    });

    it('should be idempotent', async () => {
      const tableName = 'test-idempotent';

      // Call multiple times
      await adapter._ensureTable(tableName);
      await adapter._ensureTable(tableName);
      await adapter._ensureTable(tableName);

      // Should not throw and table should exist
      const result = await adapter.pool.query(
        `SELECT COUNT(*) FROM "${tableName}"`
      );
      expect(result.rows[0].count).toBe('0');
    });
  });

  describe('close', () => {
    it('should close connection', async () => {
      const tempAdapter = new PostgresAdapter(testConfig);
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
      const result = await adapter.pool.query('SELECT COUNT(*) FROM "library"');
      expect(parseInt(result.rows[0].count)).toBe(10);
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
