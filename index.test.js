const storageModule = require('./index');
const constants = require('./constants');

// Mock the adapters module
jest.mock('./adapters', () => {
  const mockAdapter = {
    connect: jest.fn().mockResolvedValue(),
    close: jest.fn().mockResolvedValue(),
    findAll: jest.fn().mockResolvedValue([]),
    saveAll: jest.fn().mockResolvedValue(),
    findOneByPath: jest.fn().mockResolvedValue({}),
    saveOrUpdateByPath: jest.fn().mockResolvedValue()
  };

  return {
    AdapterFactory: {
      create: jest.fn(() => mockAdapter)
    },
    _mockAdapter: mockAdapter
  };
});

const { AdapterFactory, _mockAdapter } = require('./adapters');

describe('Storage Module', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    _mockAdapter.connect.mockResolvedValue();
    _mockAdapter.findAll.mockResolvedValue([]);
    _mockAdapter.saveAll.mockResolvedValue();
    _mockAdapter.findOneByPath.mockResolvedValue({});
    _mockAdapter.saveOrUpdateByPath.mockResolvedValue();
  });

  describe('init', () => {
    describe('new configuration format', () => {
      it('should initialize with explicit type and url', async () => {
        const settings = {
          storageModuleOptions: {
            type: 'mongodb',
            url: 'mongodb://localhost:27017',
            database: 'testdb'
          }
        };

        await storageModule.init(settings);

        expect(AdapterFactory.create).toHaveBeenCalledWith('mongodb', {
          url: 'mongodb://localhost:27017',
          database: 'testdb'
        });
        expect(_mockAdapter.connect).toHaveBeenCalled();
      });

      it('should initialize with postgres type', async () => {
        const settings = {
          storageModuleOptions: {
            type: 'postgres',
            url: 'postgresql://localhost:5432/testdb',
            database: 'testdb'
          }
        };

        await storageModule.init(settings);

        expect(AdapterFactory.create).toHaveBeenCalledWith('postgres', {
          url: 'postgresql://localhost:5432/testdb',
          database: 'testdb'
        });
      });
    });

    describe('legacy configuration format', () => {
      it('should initialize with mongoUrl for backward compatibility', async () => {
        const settings = {
          storageModuleOptions: {
            mongoUrl: 'mongodb://localhost:27017',
            database: 'testdb'
          }
        };

        await storageModule.init(settings);

        expect(AdapterFactory.create).toHaveBeenCalledWith('mongodb', {
          url: 'mongodb://localhost:27017',
          database: 'testdb'
        });
      });

      it('should initialize with postgresUrl', async () => {
        const settings = {
          storageModuleOptions: {
            postgresUrl: 'postgresql://localhost:5432/testdb',
            database: 'testdb'
          }
        };

        await storageModule.init(settings);

        expect(AdapterFactory.create).toHaveBeenCalledWith('postgres', {
          url: 'postgresql://localhost:5432/testdb',
          database: 'testdb'
        });
      });
    });

    describe('validation', () => {
      it('should throw error when storageModuleOptions is null', () => {
        const settings = { storageModuleOptions: null };

        expect(() => storageModule.init(settings)).toThrow('storageModuleOptions is required');
      });

      it('should throw error when no URL is provided', () => {
        const settings = {
          storageModuleOptions: {
            database: 'testdb'
          }
        };

        expect(() => storageModule.init(settings)).toThrow("Database URL is required");
      });

      it('should throw error when database is missing for MongoDB', () => {
        const settings = {
          storageModuleOptions: {
            type: 'mongodb',
            url: 'mongodb://localhost:27017'
          }
        };

        expect(() => storageModule.init(settings)).toThrow('Database name is required');
      });
    });

    describe('collection names', () => {
      it('should use default collection names', async () => {
        const settings = {
          storageModuleOptions: {
            mongoUrl: 'mongodb://localhost:27017',
            database: 'testdb'
          }
        };

        await storageModule.init(settings);

        expect(storageModule.collectionNames.flows).toBe('nodered-flows');
        expect(storageModule.collectionNames.credentials).toBe('nodered-credentials');
        expect(storageModule.collectionNames.settings).toBe('nodered-settings');
        expect(storageModule.collectionNames.sessions).toBe('nodered-sessions');
      });

      it('should override collection names with custom settings', async () => {
        const settings = {
          storageModuleOptions: {
            mongoUrl: 'mongodb://localhost:27017',
            database: 'testdb',
            collectionNames: {
              flows: 'custom-flows',
              sessions: 'custom-sessions'
            }
          }
        };

        await storageModule.init(settings);

        expect(storageModule.collectionNames.flows).toBe('custom-flows');
        expect(storageModule.collectionNames.sessions).toBe('custom-sessions');
        expect(storageModule.collectionNames.credentials).toBe('nodered-credentials');
      });
    });
  });

  describe('storage operations', () => {
    beforeEach(async () => {
      await storageModule.init({
        storageModuleOptions: {
          mongoUrl: 'mongodb://localhost:27017',
          database: 'testdb'
        }
      });
    });

    describe('getFlows', () => {
      it('should call findAll with flows collection', async () => {
        const mockFlows = [{ id: 'flow1' }, { id: 'flow2' }];
        _mockAdapter.findAll.mockResolvedValue(mockFlows);

        const result = await storageModule.getFlows();

        expect(_mockAdapter.findAll).toHaveBeenCalledWith('nodered-flows');
        expect(result).toEqual(mockFlows);
      });
    });

    describe('saveFlows', () => {
      it('should call saveAll with flows collection and data', async () => {
        const flows = [{ id: 'flow1' }, { id: 'flow2' }];

        await storageModule.saveFlows(flows);

        expect(_mockAdapter.saveAll).toHaveBeenCalledWith('nodered-flows', flows);
      });
    });

    describe('getCredentials', () => {
      it('should call findAll with credentials collection', async () => {
        const mockInfo = { node: 'node1', creds: {} };
        const mockCreds = [mockInfo];
        _mockAdapter.findAll.mockResolvedValue(mockCreds);

        const result = await storageModule.getCredentials();

        expect(_mockAdapter.findAll).toHaveBeenCalledWith('nodered-credentials');
        expect(result).toEqual(mockInfo);
      });
    });

    describe('saveCredentials', () => {
      it('should call saveAll with credentials collection and data', async () => {
        const credentials = { node: 'node1', creds: {} };

        await storageModule.saveCredentials(credentials);

        expect(_mockAdapter.saveAll).toHaveBeenCalledWith('nodered-credentials', [credentials]);
      });
    });

    describe('getSettings', () => {
      it('should call findAll with settings collection', async () => {
        const mockSettingObj = { key: 'value' };
        const mockSettings = [mockSettingObj];
        _mockAdapter.findAll.mockResolvedValue(mockSettings);

        const result = await storageModule.getSettings();

        expect(_mockAdapter.findAll).toHaveBeenCalledWith('nodered-settings');
        expect(result).toEqual(mockSettingObj);
      });
    });

    describe('saveSettings', () => {
      it('should call saveAll with settings collection and data', async () => {
        const settings = { key: 'value' };

        await storageModule.saveSettings(settings);

        expect(_mockAdapter.saveAll).toHaveBeenCalledWith('nodered-settings', [settings]);
      });
    });

    describe('getSessions', () => {
      it('should call findAll with sessions collection', async () => {
        const mockSessionObj = { session: 'data' };
        const mockSessions = [mockSessionObj];
        _mockAdapter.findAll.mockResolvedValue(mockSessions);

        const result = await storageModule.getSessions();

        expect(_mockAdapter.findAll).toHaveBeenCalledWith('nodered-sessions');
        expect(result).toEqual(mockSessionObj);
      });
    });

    describe('saveSessions', () => {
      it('should call saveAll with sessions collection and data', async () => {
        const sessions = { session: 'data' };

        await storageModule.saveSessions(sessions);

        expect(_mockAdapter.saveAll).toHaveBeenCalledWith('nodered-sessions', [sessions]);
      });
    });

    describe('getLibraryEntry', () => {
      it('should call findOneByPath with type and path', async () => {
        const mockEntry = { content: 'data' };
        _mockAdapter.findOneByPath.mockResolvedValue(mockEntry);

        const result = await storageModule.getLibraryEntry('functions', '/my/function');

        expect(_mockAdapter.findOneByPath).toHaveBeenCalledWith('functions', '/my/function');
        expect(result).toEqual(mockEntry);
      });
    });

    describe('saveLibraryEntry', () => {
      it('should call saveOrUpdateByPath with type, path, meta and body', async () => {
        const meta = { type: 'function' };
        const body = 'function code here';

        await storageModule.saveLibraryEntry('functions', '/my/function', meta, body);

        expect(_mockAdapter.saveOrUpdateByPath).toHaveBeenCalledWith(
          'functions',
          '/my/function',
          meta,
          body
        );
      });
    });

    describe('close', () => {
      it('should call adapter close', async () => {
        await storageModule.close();

        expect(_mockAdapter.close).toHaveBeenCalled();
      });
    });
  });
});

describe('Constants', () => {
  it('should have correct default collection names', () => {
    expect(constants.DefaultCollectionNames).toEqual({
      flows: 'nodered-flows',
      credentials: 'nodered-credentials',
      settings: 'nodered-settings',
      sessions: 'nodered-sessions'
    });
  });
});
