import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { NotFoundException, ConflictException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';
import { WarehouseService } from '@/modules/base/warehouse/warehouse.service';
import { WarehouseEntity } from '@/modules/base/warehouse/entities/warehouse.entity';
import { WarehouseStatus } from '@/modules/base/warehouse/warehouse.constants';

describe('WarehouseService', () => {
  let service: WarehouseService;

  const mockQb = {
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn(),
  };

  const mockWarehouseRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    softRemove: jest.fn(),
    createQueryBuilder: jest.fn().mockReturnValue(mockQb),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WarehouseService,
        {
          provide: getRepositoryToken(WarehouseEntity),
          useValue: mockWarehouseRepo,
        },
      ],
    }).compile();

    service = module.get<WarehouseService>(WarehouseService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a warehouse successfully with explicit remark', async () => {
      const dto = {
        name: '主仓库',
        code: 'WH-001',
        address: '上海市浦东新区',
        manager: '张三',
        phone: '13800138000',
        remark: '测试备注',
      };

      mockWarehouseRepo.findOne.mockResolvedValue(null);
      const createdEntity = {
        ...dto,
        status: WarehouseStatus.ACTIVE,
      };
      mockWarehouseRepo.create.mockReturnValue(createdEntity);
      const savedEntity = { id: 'wh-1', ...createdEntity };
      mockWarehouseRepo.save.mockResolvedValue(savedEntity);

      const result = await service.create(dto);

      expect(mockWarehouseRepo.findOne).toHaveBeenCalledWith({
        where: { code: dto.code },
        withDeleted: true,
      });
      expect(mockWarehouseRepo.create).toHaveBeenCalledWith({
        name: dto.name,
        code: dto.code,
        address: dto.address,
        manager: dto.manager,
        phone: dto.phone,
        status: WarehouseStatus.ACTIVE,
        remark: dto.remark,
      });
      expect(mockWarehouseRepo.save).toHaveBeenCalledWith(createdEntity);
      expect(result).toEqual(savedEntity);
    });

    it('should throw ConflictException when code already exists', async () => {
      const dto = {
        name: '主仓库',
        code: 'WH-001',
      };

      mockWarehouseRepo.findOne.mockResolvedValue({
        id: 'existing-1',
        code: dto.code,
      });

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
      await expect(service.create(dto)).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringContaining(dto.code),
        }),
      );
      expect(mockWarehouseRepo.create).not.toHaveBeenCalled();
      expect(mockWarehouseRepo.save).not.toHaveBeenCalled();
    });

    it('should not catch QueryFailedError on save (race condition)', async () => {
      const dto = {
        name: '主仓库',
        code: 'WH-001',
      };

      mockWarehouseRepo.findOne.mockResolvedValue(null);
      mockWarehouseRepo.create.mockReturnValue({ ...dto });
      const raceError = new QueryFailedError(
        'INSERT INTO warehouses ...',
        [],
        new Error('23505'),
      );
      mockWarehouseRepo.save.mockRejectedValue(raceError);

      await expect(service.create(dto)).rejects.toThrow(QueryFailedError);
      await expect(service.create(dto)).rejects.toThrow(raceError);
    });
  });

  describe('findAll', () => {
    it('should apply keyword ILIKE OR across name/code/manager', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll({ page: 1, pageSize: 10, keyword: '主仓库' });

      expect(mockWarehouseRepo.createQueryBuilder).toHaveBeenCalledWith('w');
      expect(mockQb.andWhere).toHaveBeenCalledWith(
        '(w.name ILIKE :kw OR w.code ILIKE :kw OR w.manager ILIKE :kw)',
        { kw: '%主仓库%' },
      );
    });

    it('should apply status AND filter', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll({
        page: 1,
        pageSize: 10,
        status: WarehouseStatus.ACTIVE,
      });

      expect(mockQb.andWhere).toHaveBeenCalledWith('w.status = :status', {
        status: WarehouseStatus.ACTIVE,
      });
    });

    it('should apply code AND filter', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll({ page: 1, pageSize: 10, code: 'WH-001' });

      expect(mockQb.andWhere).toHaveBeenCalledWith('w.code = :code', {
        code: 'WH-001',
      });
    });

    it('should paginate with skip and take', async () => {
      mockQb.getManyAndCount.mockResolvedValue([[], 0]);

      await service.findAll({ page: 3, pageSize: 20 });

      expect(mockQb.skip).toHaveBeenCalledWith(40);
      expect(mockQb.take).toHaveBeenCalledWith(20);
    });

    it('should return items, total, page, pageSize', async () => {
      const items = [
        { id: '1', name: '仓库A', code: 'WH-001' },
        { id: '2', name: '仓库B', code: 'WH-002' },
      ];
      mockQb.getManyAndCount.mockResolvedValue([items, 2]);

      const result = await service.findAll({ page: 1, pageSize: 10 });

      expect(result).toEqual({
        items,
        total: 2,
        page: 1,
        pageSize: 10,
      });
      expect(mockQb.orderBy).toHaveBeenCalledWith('w.createdAt', 'DESC');
      expect(mockQb.getManyAndCount).toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('should return entity when found', async () => {
      const entity = { id: 'wh-1', name: '主仓库', code: 'WH-001' };
      mockWarehouseRepo.findOne.mockResolvedValue(entity);

      const result = await service.findOne('wh-1');

      expect(mockWarehouseRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'wh-1' },
      });
      expect(result).toEqual(entity);
    });

    it('should throw NotFoundException when not found', async () => {
      mockWarehouseRepo.findOne.mockResolvedValue(null);

      await expect(service.findOne('not-exist')).rejects.toThrow(
        NotFoundException,
      );
      await expect(service.findOne('not-exist')).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringContaining('仓库'),
        }),
      );
    });
  });

  describe('update', () => {
    it('should update fields via whitelist (name, address, manager, phone, status, remark)', async () => {
      const existing = {
        id: 'wh-1',
        name: '旧名称',
        code: 'WH-001',
        address: '旧地址',
        manager: '旧经理',
        phone: '13800000000',
        status: WarehouseStatus.INACTIVE,
        remark: '旧备注',
      };
      const dto = {
        name: '新名称',
        address: '新地址',
        manager: '新经理',
        phone: '13900000000',
        status: WarehouseStatus.ACTIVE,
        remark: '新备注',
      };

      mockWarehouseRepo.findOne.mockResolvedValue({ ...existing });
      mockWarehouseRepo.save.mockImplementation((entity) =>
        Promise.resolve({ ...entity }),
      );

      const result = await service.update('wh-1', dto);

      expect(result.name).toBe('新名称');
      expect(result.address).toBe('新地址');
      expect(result.manager).toBe('新经理');
      expect(result.phone).toBe('13900000000');
      expect(result.status).toBe(WarehouseStatus.ACTIVE);
      expect(result.remark).toBe('新备注');
      expect(mockWarehouseRepo.save).toHaveBeenCalled();
    });

    it('should NOT update code', async () => {
      const existing = {
        id: 'wh-1',
        name: '仓库',
        code: 'WH-001',
        address: '地址',
        manager: '经理',
        phone: '13800000000',
        status: WarehouseStatus.ACTIVE,
        remark: '备注',
      };
      const dto = {
        name: '新名称',
      };

      mockWarehouseRepo.findOne.mockResolvedValue({ ...existing });
      mockWarehouseRepo.save.mockImplementation((entity) =>
        Promise.resolve({ ...entity }),
      );

      const result = await service.update('wh-1', dto as any);

      expect(result.code).toBe('WH-001');
    });

    it('should only update provided fields (undefined fields not touched)', async () => {
      const existing = {
        id: 'wh-1',
        name: '旧名称',
        code: 'WH-001',
        address: '旧地址',
        manager: '旧经理',
        phone: '13800000000',
        status: WarehouseStatus.INACTIVE,
        remark: '旧备注',
      };
      const dto = {
        name: '新名称',
      };

      const existingCopy = { ...existing };
      mockWarehouseRepo.findOne.mockResolvedValue(existingCopy);
      mockWarehouseRepo.save.mockImplementation((entity) =>
        Promise.resolve({ ...entity }),
      );

      const result = await service.update('wh-1', dto as any);

      expect(result.name).toBe('新名称');
      expect(result.address).toBe('旧地址');
      expect(result.manager).toBe('旧经理');
      expect(result.phone).toBe('13800000000');
      expect(result.status).toBe(WarehouseStatus.INACTIVE);
      expect(result.remark).toBe('旧备注');
    });

    it('should throw NotFoundException when warehouse not found', async () => {
      mockWarehouseRepo.findOne.mockResolvedValue(null);

      await expect(
        service.update('not-exist', { name: '新名称' } as any),
      ).rejects.toThrow(NotFoundException);
      expect(mockWarehouseRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('should soft remove and return success', async () => {
      const entity = { id: 'wh-1', name: '主仓库', code: 'WH-001' };
      mockWarehouseRepo.findOne.mockResolvedValue(entity);
      mockWarehouseRepo.softRemove.mockResolvedValue(entity);

      const result = await service.remove('wh-1');

      expect(mockWarehouseRepo.softRemove).toHaveBeenCalledWith(entity);
      expect(result).toEqual({ success: true });
    });

    it('should throw NotFoundException when warehouse not found', async () => {
      mockWarehouseRepo.findOne.mockResolvedValue(null);

      await expect(service.remove('not-exist')).rejects.toThrow(
        NotFoundException,
      );
      expect(mockWarehouseRepo.softRemove).not.toHaveBeenCalled();
    });
  });
});
