import { ArgumentsHost } from '@nestjs/common';
import { QueryFailedFilter } from '@/common/filters/query-failed.filter';
import { QueryFailedError } from 'typeorm';

describe('QueryFailedFilter', () => {
  let filter: QueryFailedFilter;
  let mockResponse: { status: jest.Mock; json: jest.Mock };
  let mockRequest: { url: string };
  let mockHost: ArgumentsHost;

  beforeEach(() => {
    filter = new QueryFailedFilter();
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    mockRequest = {
      url: '/api/v1/test',
    };
    mockHost = {
      switchToHttp: jest.fn().mockReturnValue({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
    } as unknown as ArgumentsHost;
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should return 409 + code 40901 for pgCode 23505 (unique violation)', () => {
    const exception = new QueryFailedError('INSERT INTO ...', [], { code: '23505' });

    filter.catch(exception, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(409);
    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 40901,
        message: '数据重复，请检查唯一字段',
        path: '/api/v1/test',
      }),
    );
  });

  it('should return 409 + code 40902 for pgCode 23503 (foreign key violation)', () => {
    const exception = new QueryFailedError('DELETE FROM ...', [], { code: '23503' });

    filter.catch(exception, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(409);
    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 40902,
        message: '操作失败，存在关联引用',
        path: '/api/v1/test',
      }),
    );
  });

  it('should return 500 + code 50000 for default (other errors)', () => {
    const exception = new QueryFailedError('SELECT ...', [], { code: '12345' });

    filter.catch(exception, mockHost);

    expect(mockResponse.status).toHaveBeenCalledWith(500);
    expect(mockResponse.json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 50000,
        message: '数据库操作失败',
        path: '/api/v1/test',
      }),
    );
  });
});
