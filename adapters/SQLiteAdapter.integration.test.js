/**
 * Integration tests for SQLiteAdapter
 *
 * These tests use an in-memory SQLite database, so no external setup is required.
 *
 * Run with: npm run test:integration:sqlite
 */

const SQLiteAdapter = require('./SQLiteAdapter');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Skip tests if SKIP_INTEGRATION is set
const describeIntegration = process.env.SKIP_INTEGRATION ? describe.skip : describe;

describeIntegration('SQLiteAdapter Integration Tests', () => {
  let adapter;
  let testDbPath;

  beforeAll(async () => {
    // Create a temp file for testing
    testDbPath = path.join(os.tmpdir(), `nodered-test-${Date.now()}.db`);

    adapter = new SQLiteAdapter({
      url: testDbPath,
      database: 'nodered_test'
    });
    await adapter.connect();
  });

  afterAll(async () => {
    if (adapter) {
      await adapter.close();
    }

    // Clean up temp file
    if (testDbPath && fs.existsSync(testDbPath)) {
      fs.unlinkSync(testDbPath);
      // Also clean up WAL and SHM files if they exist
      if (fs.existsSync(testDbPath + '-wal')) {
        fs.unlinkSync(testDbPath + '-wal');
      }
      if (fs.existsSync(testDbPath + '-shm')) {
        fs.unlinkSync(testDbPath + '-shm');
      }
    }
  });

  beforeEach(async () => {
    // Clean up tables before each test
    if (adapter && adapter.db) {
      const tables = adapter.db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='table' AND name NOT LIKE 'sqlite_%'
      `).all();

      for (const table of tables) {
        adapter.db.exec(`DROP TABLE IF EXISTS "${table.name}"`);
      }
    }
  });

  describe('connection', () => {
    it('should connect to SQLite successfully', async () => {
      expect(adapter.db).toBeDefined();
    });

    it('should enable WAL mode', async () => {
      const result = adapter.db.pragma('journal_mode');
      expect(result[0].journal_mode).toBe('wal');
    });

    it('should handle in-memory database', async () => {
      const memAdapter = new SQLiteAdapter({
        url: ':memory:',
        database: 'memory_test'
      });
      await memAdapter.connect();

      expect(memAdapter.db).toBeDefined();

      await memAdapter.close();
    });

    it('should handle sqlite:// URL prefix', async () => {
      const tempPath = path.join(os.tmpdir(), `test-prefix-${Date.now()}.db`);
      const prefixAdapter = new SQLiteAdapter({
        url: `sqlite://${tempPath}`,
        database: 'test'
      });
      await prefixAdapter.connect();

      expect(prefixAdapter.db).toBeDefined();

      await prefixAdapter.close();
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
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

      const insert = adapter.db.prepare(
        `INSERT INTO "${tableName}" (data) VALUES (?)`
      );
      for (const doc of testDocs) {
        insert.run(JSON.stringify(doc));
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

      const result = adapter.db.prepare(`SELECT data FROM "${tableName}"`).all();
      expect(result).toHaveLength(2);
      expect(JSON.parse(result[0].data).id).toBe('flow1');
      expect(JSON.parse(result[1].data).id).toBe('flow2');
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

      const result = adapter.db.prepare(`SELECT data FROM "${tableName}"`).all();
      expect(result).toHaveLength(2);
      expect(result.map(r => JSON.parse(r.data).id).sort()).toEqual(['new1', 'new2']);
    });

    it('should handle empty array', async () => {
      const tableName = 'test-flows';

      // Insert some data first
      await adapter.saveAll(tableName, [{ id: 'test' }]);

      // Save empty array
      await adapter.saveAll(tableName, []);

      const result = adapter.db.prepare(`SELECT data FROM "${tableName}"`).all();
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

      adapter.db.prepare(
        `INSERT INTO "${tableName}" (path, data) VALUES (?, ?)`
      ).run('/test', '{}');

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

      const result = adapter.db.prepare(
        `SELECT * FROM "${tableName}" WHERE path = ?`
      ).all('/functions/new');

      expect(result).toHaveLength(1);
      expect(JSON.parse(result[0].meta)).toEqual(meta);
      expect(JSON.parse(result[0].body)).toEqual(body);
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

      const result = adapter.db.prepare(`SELECT * FROM "${tableName}"`).all();
      expect(result).toHaveLength(1);

      const body = await adapter.findOneByPath(tableName, '/functions/test');
      expect(body).toEqual({ code: 'new code' });
    });
  });

  describe('_ensureTable', () => {
    it('should create table with correct schema', async () => {
      const tableName = 'test-schema';
      await adapter._ensureTable(tableName);

      const result = adapter.db.prepare(`
        PRAGMA table_info("${tableName}")
      `).all();

      const columns = result.map(r => r.name);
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

      const result = adapter.db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name=? AND name LIKE '%path%'
      `).all(tableName);

      expect(result.length).toBeGreaterThan(0);
    });

    it('should be idempotent', async () => {
      const tableName = 'test-idempotent';

      // Call multiple times
      await adapter._ensureTable(tableName);
      await adapter._ensureTable(tableName);
      await adapter._ensureTable(tableName);

      // Should not throw and table should exist
      const result = adapter.db.prepare(
        `SELECT COUNT(*) as count FROM "${tableName}"`
      ).get();
      expect(result.count).toBe(0);
    });
  });

  describe('close', () => {
    it('should close connection', async () => {
      const tempPath = path.join(os.tmpdir(), `test-close-${Date.now()}.db`);
      const tempAdapter = new SQLiteAdapter({
        url: tempPath,
        database: 'test'
      });
      await tempAdapter.connect();

      expect(tempAdapter.db).toBeDefined();

      await tempAdapter.close();

      expect(tempAdapter.db).toBeNull();

      // Clean up
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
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

    it('should handle sequential operations', async () => {
      // SQLite is synchronous, so we test sequential operations
      for (let i = 0; i < 10; i++) {
        await adapter.saveOrUpdateByPath('library', `/func/${i}`, { index: i }, { code: `code ${i}` });
      }

      // Verify all were saved
      const result = adapter.db.prepare('SELECT COUNT(*) as count FROM "library"').get();
      expect(result.count).toBe(10);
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

    it('should handle Unicode content', async () => {
      const unicodeData = {
        id: 'unicode-test',
        content: '日本語 中文 한국어 العربية',
        emoji: '👋🌍🎉'
      };

      await adapter.saveAll('test-unicode', [unicodeData]);

      const result = await adapter.findAll('test-unicode');
      expect(result).toHaveLength(1);
      expect(result[0].content).toBe(unicodeData.content);
      expect(result[0].emoji).toBe(unicodeData.emoji);
    });
  });
});
