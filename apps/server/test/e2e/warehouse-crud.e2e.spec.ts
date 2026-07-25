import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError, Repository } from 'typeorm';
import { WarehouseService } from '@/modules/base/warehouse/warehouse.service';
import { WarehouseEntity } from '@/modules/base/warehouse/entities/warehouse.entity';
import { WarehouseStatus } from '@/modules/base/warehouse/warehouse.constants';
import { CreateWarehouseDto } from '@/modules/base/warehouse/dto/create-warehouse.dto';
import { UpdateWarehouseDto } from '@/modules/base/warehouse/dto/update-warehouse.dto';
import { WarehouseQueryDto } from '@/modules/base/warehouse/dto/warehouse-query.dto';

describe('Warehouse CRUD e2e flow', () => {
  let service: WarehouseService;
  let storage: Map<string, any>;
  let codeIndex: Map<string, any>;
  let mockQb: any;
  let warehouseRepo: jest.Mocked<Repository<WarehouseEntity>>;

  beforeEach(() => {
    storage = new Map();
    codeIndex = new Map();

    mockQb = {
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn(),
    };

    warehouseRepo = {
      findOne: jest.fn(async ({ where, withDeleted }: { where: any; withDeleted?: boolean }) => {
        if (where.id) {
          const item = storage.get(where.id);
          if (item && (withDeleted || !item.deletedAt)) {
            return item;
          }
          return null;
        }
        if (where.code) {
          const item = codeIndex.get(where.code);
          if (item && (withDeleted || !item.deletedAt)) {
            return item;
          }
          return null;
        }
        return null;
      }),
      create: jest.fn((data: any) => ({ ...data, id: 'generated-id' }) as any),
      save: jest.fn(async (entity: any) => {
        storage.set(entity.id, entity);
        codeIndex.set(entity.code, entity);
        return entity;
      }),
      softRemove: jest.fn(async (entity: any) => {
        const stored = storage.get(entity.id);
        if (stored) {
          stored.deletedAt = new Date();
          storage.set(entity.id, stored);
          codeIndex.set(stored.code, stored);
        }
        return;
      }),
      createQueryBuilder: jest.fn().mockReturnValue(mockQb),
    } as any;

    service = new WarehouseService(warehouseRepo as any);
  });

  it('walks through the full CRUD lifecycle (create → findOne → findAll → update → remove)', async () => {
    const createDto: CreateWarehouseDto = {
      name: '主仓库',
      code: 'WH-MAIN',
      manager: '李四',
      phone: '13800000000',
      status: WarehouseStatus.ACTIVE,
      remark: '主要仓库',
    };

    const created = await service.create(createDto);
    expect(created).toBeDefined();
    expect(created.id).toBe('generated-id');
    expect(created.name).toBe('主仓库');
    expect(created.code).toBe('WH-MAIN');
    expect(created.manager).toBe('李四');
    expect(created.phone).toBe('13800000000');
    expect(created.status).toBe(WarehouseStatus.ACTIVE);
    expect(created.remark).toBe('主要仓库');
    expect(warehouseRepo.findOne).toHaveBeenCalledTimes(1);

    const foundOne = await service.findOne('generated-id');
    expect(foundOne).toBeDefined();
    expect(foundOne.id).toBe('generated-id');
    expect(foundOne.code).toBe('WH-MAIN');

    mockQb.getManyAndCount.mockResolvedValue([[created], 1]);

    const query: WarehouseQueryDto = { page: 1, pageSize: 10 };
    const all = await service.findAll(query);
    expect(all).toEqual({
      items: [created],
      total: 1,
      page: 1,
      pageSize: 10,
    });
    expect(mockQb.andWhere).not.toHaveBeenCalled();
    expect(mockQb.orderBy).toHaveBeenCalledWith('w.createdAt', 'DESC');
    expect(mockQb.skip).toHaveBeenCalledWith(0);
    expect(mockQb.take).toHaveBeenCalledWith(10);

    const updateDto: UpdateWarehouseDto = { name: 'Updated' };
    const updated = await service.update('generated-id', updateDto);
    expect(updated.name).toBe('Updated');
    expect(updated.code).toBe('WH-MAIN');
    expect(storage.get('generated-id').name).toBe('Updated');

    const removed = await service.remove('generated-id');
    expect(removed).toEqual({ success: true });
    expect(warehouseRepo.softRemove).toHaveBeenCalledTimes(1);
    expect(storage.get('generated-id').deletedAt).toBeInstanceOf(Date);
  });

  it('should throw ConflictException when code already exists (with soft-deleted)', async () => {
    const existing: any = {
      id: 'existing-id',
      name: '旧仓库',
      code: 'WH-DUP',
      status: WarehouseStatus.ACTIVE,
      deletedAt: new Date(),
    };
    storage.set(existing.id, existing);
    codeIndex.set(existing.code, existing);

    const dto: CreateWarehouseDto = {
      name: '新仓库',
      code: 'WH-DUP',
      status: WarehouseStatus.ACTIVE,
    };

    await expect(service.create(dto)).rejects.toThrow(ConflictException);
    expect(warehouseRepo.save).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when updating a missing warehouse', async () => {
    const dto: UpdateWarehouseDto = { name: 'NotFound' };
    await expect(service.update('missing-id', dto)).rejects.toThrow(NotFoundException);
    expect(warehouseRepo.save).not.toHaveBeenCalled();
  });

  it('should throw NotFoundException when removing a missing warehouse', async () => {
    await expect(service.remove('missing-id')).rejects.toThrow(NotFoundException);
    expect(warehouseRepo.softRemove).not.toHaveBeenCalled();
  });

  it('should not swallow QueryFailedError on concurrent same code (race condition)', async () => {
    warehouseRepo.findOne.mockResolvedValueOnce(null);
    warehouseRepo.save.mockRejectedValueOnce(
      new QueryFailedError('INSERT INTO warehouses ...', [], { code: '23505' }),
    );

    const dto: CreateWarehouseDto = {
      name: '竞态仓库',
      code: 'WH-RACE',
      status: WarehouseStatus.ACTIVE,
    };

    await expect(service.create(dto)).rejects.toThrow(QueryFailedError);
    expect(warehouseRepo.findOne).toHaveBeenCalledTimes(1);
    expect(warehouseRepo.save).toHaveBeenCalledTimes(1);
  });
});
