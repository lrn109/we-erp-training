import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto';
import { WarehouseQueryDto } from './dto/warehouse-query.dto';
import { WarehouseEntity } from './entities/warehouse.entity';
import { WarehouseStatus } from './warehouse.constants';

@Injectable()
export class WarehouseService {
  constructor(
    @InjectRepository(WarehouseEntity)
    private readonly warehouseRepo: Repository<WarehouseEntity>,
  ) {}

  async create(dto: CreateWarehouseDto) {
    const existing = await this.warehouseRepo.findOne({
      where: { code: dto.code },
      withDeleted: true,
    });
    if (existing) {
      throw new ConflictException(`仓库编码 ${dto.code} 已存在`);
    }

    const entity = this.warehouseRepo.create({
      name: dto.name,
      code: dto.code,
      address: dto.address,
      manager: dto.manager,
      phone: dto.phone,
      status: dto.status ?? WarehouseStatus.ACTIVE,
      remark: dto.remark,
    });

    return this.warehouseRepo.save(entity);
  }

  async findAll(query: WarehouseQueryDto) {
    const { page = 1, pageSize = 10, keyword, status, code } = query;
    const qb = this.warehouseRepo.createQueryBuilder('w');

    if (keyword) {
      qb.andWhere(
        '(w.name ILIKE :kw OR w.code ILIKE :kw OR w.manager ILIKE :kw)',
        { kw: `%${keyword}%` },
      );
    }

    if (status) {
      qb.andWhere('w.status = :status', { status });
    }

    if (code) {
      qb.andWhere('w.code = :code', { code });
    }

    qb.orderBy('w.createdAt', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);

    const [items, total] = await qb.getManyAndCount();
    return { items, total, page, pageSize };
  }

  async findOne(id: string) {
    const entity = await this.warehouseRepo.findOne({
      where: { id },
    });
    if (!entity) {
      throw new NotFoundException('仓库不存在');
    }
    return entity;
  }

  async update(id: string, dto: UpdateWarehouseDto) {
    const entity = await this.findOne(id);

    if (dto.name !== undefined) entity.name = dto.name;
    if (dto.address !== undefined) entity.address = dto.address;
    if (dto.manager !== undefined) entity.manager = dto.manager;
    if (dto.phone !== undefined) entity.phone = dto.phone;
    if (dto.status !== undefined) entity.status = dto.status;
    if (dto.remark !== undefined) entity.remark = dto.remark;
    return this.warehouseRepo.save(entity);
  }

  async remove(id: string) {
    const entity = await this.findOne(id);
    await this.warehouseRepo.softRemove(entity);
    return { success: true };
  }
}
