/**
 * Integration tests for the main storage module
 *
 * These tests require running database instances.
 * Start them with: docker-compose up -d
 *
 * Run with: npm run test:integration
 */

const storageModule = require('./index');

// Skip tests if SKIP_INTEGRATION is set
const describeIntegration = process.env.SKIP_INTEGRATION ? describe.skip : describe;

describeIntegration('Storage Module Integration Tests', () => {
  // Test configurations for different databases
  const testConfigs = {
    mongodb: {
      type: 'mongodb',
      url: process.env.MONGO_URL || 'mongodb://localhost:27017',
      database: process.env.MONGO_DATABASE || 'nodered_integration_test'
    },
    postgres: {
      type: 'postgres',
      url: process.env.POSTGRES_URL || 'postgresql://nodered:nodered@localhost:5432/nodered_test'
    }
  };

  // Determine which databases to test
  const databasesToTest = (process.env.TEST_DATABASES || 'mongodb,postgres').split(',');

  databasesToTest.forEach(dbType => {
    const config = testConfigs[dbType.trim()];
    if (!config) return;

    describe(`with ${dbType}`, () => {
      beforeAll(async () => {
        await storageModule.init({
          storageModuleOptions: {
            ...config,
            collectionNames: {
              flows: `test-flows-${Date.now()}`,
              credentials: `test-credentials-${Date.now()}`,
              settings: `test-settings-${Date.now()}`,
              sessions: `test-sessions-${Date.now()}`
            }
          }
        });
      });

      afterAll(async () => {
        await storageModule.close();
      });

      describe('flows', () => {
        it('should save and retrieve flows', async () => {
          const flows = [
            { id: 'flow1', type: 'tab', label: 'Test Flow' },
            { id: 'node1', type: 'inject', z: 'flow1', wires: [['node2']] },
            { id: 'node2', type: 'debug', z: 'flow1' }
          ];

          await storageModule.saveFlows(flows);
          const result = await storageModule.getFlows();

          expect(result).toHaveLength(3);
          expect(result.find(f => f.id === 'flow1').label).toBe('Test Flow');
        });

        it('should replace flows on subsequent saves', async () => {
          await storageModule.saveFlows([{ id: 'old-flow', type: 'tab' }]);
          await storageModule.saveFlows([{ id: 'new-flow', type: 'tab' }]);

          const result = await storageModule.getFlows();
          expect(result).toHaveLength(1);
          expect(result[0].id).toBe('new-flow');
        });

        it('should handle empty flows', async () => {
          await storageModule.saveFlows([]);
          const result = await storageModule.getFlows();
          expect(result).toEqual([]);
        });
      });

      describe('credentials', () => {
        it('should save and retrieve credentials', async () => {
          const credentials = {
            node1: { username: 'user', password: 'pass' },
            node2: { apiKey: 'key123' }
          };

          await storageModule.saveCredentials(credentials);
          const result = await storageModule.getCredentials();

          expect(result).toBeDefined();
        });

        it('should handle complex credential structures', async () => {
          const credentials = {
            'mqtt-broker': {
              user: 'admin',
              password: 'secret',
              clientCert: 'cert-data',
              privateKey: 'key-data'
            }
          };

          await storageModule.saveCredentials(credentials);
          const result = await storageModule.getCredentials();

          expect(result).toBeDefined();
        });
      });

      describe('settings', () => {
        it('should save and retrieve settings', async () => {
          const settings = {
            editor: {
              view: {
                'view-grid-size': 20,
                'view-snap-grid': true
              }
            },
            flowFilePretty: true
          };

          await storageModule.saveSettings(settings);
          const result = await storageModule.getSettings();

          expect(result).toBeDefined();
        });
      });

      describe('sessions', () => {
        it('should save and retrieve sessions', async () => {
          const sessions = {
            'session-123': {
              user: 'admin',
              accessToken: 'token-abc',
              expires: Date.now() + 3600000
            }
          };

          await storageModule.saveSessions(sessions);
          const result = await storageModule.getSessions();

          expect(result).toBeDefined();
        });
      });

      describe('library entries', () => {
        it('should save and retrieve library entry', async () => {
          const type = 'functions';
          const path = '/test/myfunction';
          const meta = { type: 'function', name: 'myfunction' };
          const body = 'return msg;';

          await storageModule.saveLibraryEntry(type, path, meta, body);
          const result = await storageModule.getLibraryEntry(type, path);

          expect(result).toBeDefined();
        });

        it('should return empty object for non-existent library entry', async () => {
          const result = await storageModule.getLibraryEntry('functions', '/nonexistent');
          expect(result).toEqual({});
        });

        it('should update existing library entry', async () => {
          const type = 'flows';
          const path = '/examples/test';

          await storageModule.saveLibraryEntry(type, path, {}, { version: 1 });
          await storageModule.saveLibraryEntry(type, path, {}, { version: 2 });

          const result = await storageModule.getLibraryEntry(type, path);
          expect(result.version).toBe(2);
        });
      });

      describe('full workflow simulation', () => {
        it('should handle typical Node-RED startup sequence', async () => {
          // Simulate Node-RED loading saved data on startup
          const flows = await storageModule.getFlows();
          const credentials = await storageModule.getCredentials();
          const settings = await storageModule.getSettings();

          // Simulate deploying new flows
          const newFlows = [
            { id: 'tab1', type: 'tab', label: 'Main Flow' },
            { id: 'inject1', type: 'inject', z: 'tab1' },
            { id: 'function1', type: 'function', z: 'tab1', func: 'return msg;' },
            { id: 'debug1', type: 'debug', z: 'tab1' }
          ];

          await storageModule.saveFlows(newFlows);

          // Save associated credentials
          await storageModule.saveCredentials({
            'inject1': { some: 'credential' }
          });

          // Verify saved state
          const savedFlows = await storageModule.getFlows();
          expect(savedFlows).toHaveLength(4);
        });

        it('should handle multiple deploy operations', async () => {
          for (let i = 0; i < 5; i++) {
            await storageModule.saveFlows([
              { id: `flow-${i}`, type: 'tab', label: `Flow ${i}` }
            ]);
          }

          const result = await storageModule.getFlows();
          expect(result).toHaveLength(1);
          expect(result[0].id).toBe('flow-4');
        });
      });
    });
  });
});

describe('Storage Module Configuration Tests', () => {
  afterEach(async () => {
    await storageModule.close();
  });

  it('should use custom collection names', async () => {
    await storageModule.init({
      storageModuleOptions: {
        type: 'mongodb',
        url: process.env.MONGO_URL || 'mongodb://localhost:27017',
        database: 'nodered_integration_test',
        collectionNames: {
          flows: 'custom-flows',
          credentials: 'custom-creds'
        }
      }
    });

    expect(storageModule.collectionNames.flows).toBe('custom-flows');
    expect(storageModule.collectionNames.credentials).toBe('custom-creds');
    // Should still have defaults for others
    expect(storageModule.collectionNames.settings).toBe('nodered-settings');
  });

  it('should support legacy mongoUrl configuration', async () => {
    await storageModule.init({
      storageModuleOptions: {
        mongoUrl: process.env.MONGO_URL || 'mongodb://localhost:27017',
        database: 'nodered_integration_test'
      }
    });

    const flows = await storageModule.getFlows();
    expect(Array.isArray(flows)).toBe(true);
  });
});
