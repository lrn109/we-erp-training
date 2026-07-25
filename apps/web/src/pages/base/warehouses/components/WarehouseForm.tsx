import { Modal, Form, Input, Switch, message } from 'antd';
import { useEffect } from 'react';
import type { Warehouse } from '@/types/base';
import * as baseService from '@/services/base.service';

interface WarehouseFormProps {
  visible: boolean;
  editingWarehouse: Warehouse | null;
  onCancel: () => void;
  onSuccess: () => void;
}

export default function WarehouseForm({
  visible,
  editingWarehouse,
  onCancel,
  onSuccess,
}: WarehouseFormProps) {
  const [form] = Form.useForm();
  const isEdit = !!editingWarehouse;

  useEffect(() => {
    if (visible) {
      if (editingWarehouse) {
        form.setFieldsValue({
          name: editingWarehouse.name,
          code: editingWarehouse.code,
          address: editingWarehouse.address,
          manager: editingWarehouse.manager,
          phone: editingWarehouse.phone,
          status: editingWarehouse.status === 'active',
          remark: editingWarehouse.remark,
        });
      } else {
        form.resetFields();
      }
    }
  }, [visible, editingWarehouse, form]);

  const handleOk = async () => {
    try {
      const values = await form.validateFields();
      const payload = {
        ...values,
        status: values.status ? 'active' : 'inactive',
      };
      if (isEdit) {
        await baseService.updateWarehouse(editingWarehouse!.id, payload);
      } else {
        await baseService.createWarehouse(payload);
      }
      message.success(isEdit ? '更新成功' : '创建成功');
      onSuccess();
    } catch (err: any) {
      // Form validation errors are already shown by Ant Design; only surface API errors.
      if (err?.errorFields?.length) {
        return;
      }
      const msg = err?.response?.data?.message ?? err?.message ?? '操作失败';
      message.error(msg);
    }
  };

  return (
    <Modal
      title={isEdit ? '编辑仓库' : '新增仓库'}
      open={visible}
      onOk={handleOk}
      onCancel={onCancel}
      destroyOnClose
    >
      <Form form={form} layout="vertical" initialValues={{ status: true }}>
        <Form.Item
          name="name"
          label="仓库名称"
          rules={[{ required: true, message: '请输入仓库名称' }]}
        >
          <Input placeholder="请输入仓库名称" />
        </Form.Item>
        <Form.Item
          name="code"
          label="仓库编码"
          rules={[
            { required: true, message: '请输入仓库编码' },
            { pattern: /^[A-Za-z0-9_-]{2,50}$/, message: '编码只能包含字母、数字、下划线、连字符' },
          ]}
        >
          <Input placeholder="请输入仓库编码" disabled={isEdit} />
        </Form.Item>
        <Form.Item name="address" label="地址">
          <Input placeholder="请输入地址" />
        </Form.Item>
        <Form.Item name="manager" label="负责人">
          <Input placeholder="请输入负责人" />
        </Form.Item>
        <Form.Item
          name="phone"
          label="联系电话"
          rules={[{ pattern: /^1[3-9]\d{9}$|^\d{3,4}-?\d{7,8}$/, message: '手机号格式不正确' }]}
        >
          <Input placeholder="请输入联系电话" />
        </Form.Item>
        <Form.Item name="remark" label="备注">
          <Input.TextArea rows={3} placeholder="请输入备注" />
        </Form.Item>
        <Form.Item name="status" label="状态" valuePropName="checked">
          <Switch checkedChildren="启用" unCheckedChildren="禁用" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
