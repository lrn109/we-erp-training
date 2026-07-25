import {
  IsNotEmpty,
  IsString,
  IsOptional,
  Length,
  Matches,
  IsEnum,
} from 'class-validator';

import { WarehouseStatus } from '../warehouse.constants';

export class CreateWarehouseDto {
  @IsString()
  @IsNotEmpty()
  @Length(2, 100)
  name!: string;

  @IsString()
  @IsNotEmpty()
  @Length(2, 50)
  @Matches(/^[A-Za-z0-9_-]{2,50}$/, { message: '编码只能包含字母、数字、下划线、连字符' })
  code!: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsString()
  @IsOptional()
  @Length(1, 50)
  manager?: string;

  @IsString()
  @IsOptional()
  @Length(0, 20)
  @Matches(/^1[3-9]\d{9}$|^\d{3,4}-?\d{7,8}$/, { message: '手机号格式不正确' })
  phone?: string;

  @IsEnum(WarehouseStatus)
  @IsOptional()
  status?: WarehouseStatus;

  @IsString()
  @IsOptional()
  @Length(0, 500)
  remark?: string;
}
