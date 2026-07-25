import {
  DashboardOutlined,
  SettingOutlined,
  TeamOutlined,
  SafetyOutlined,
  AuditOutlined,
  FileProtectOutlined,
  AppstoreOutlined,
  TagOutlined,
  SkinOutlined,
  TeamOutlined as ContactsOutlined,
  ControlOutlined,
  HomeOutlined,
  ShoppingCartOutlined,
  InboxOutlined,
  DatabaseOutlined,
  DollarOutlined,
  BankOutlined,
  ExportOutlined,
  BarChartOutlined,
} from '@ant-design/icons';
import AuthGuard from '../layouts/AuthGuard';
import BasicLayout from '../layouts/BasicLayout';
import ForbiddenPage from '../pages/403';
import NotFoundPage from '../pages/404';
import LoginPage from '../pages/login';
import DashboardPage from '../pages/dashboard';
import CategoryListPage from '../pages/base/categories';
import StyleListPage from '../pages/base/styles';
import VendorListPage from '../pages/base/vendors';
import ConfigListPage from '../pages/base/configs';
import WarehouseListPage from '../pages/base/warehouses';
import AuditLogListPage from '../pages/system/audit-logs';
import PermissionListPage from '../pages/system/permissions';
import RoleListPage from '../pages/system/roles';
import UserListPage from '../pages/system/users';
import PurchaseOrderListPage from '../pages/purchase/orders';
import InboundOrderListPage from '../pages/purchase/inbound';
import MaterialListPage from '../pages/inventory/materials';
import SaleOrderListPage from '../pages/sale/orders';
import FinanceCharges from '../pages/finance/charges';
import FinanceReceivables from '../pages/finance/receivables';
import FinancePayables from '../pages/finance/payables';
import FinanceTransactions from '../pages/finance/transactions';
import OutboundLend from '../pages/outbound/lend';
import OutboundModify from '../pages/outbound/modify';
import OutboundDispose from '../pages/outbound/dispose';
import InventoryChecks from '../pages/inventory/checks';
import ReportSalesDetail from '../pages/report/sales-detail';
import ReportMonthlySales from '../pages/report/monthly-sales';
import ReportSalesCategory from '../pages/report/sales-category';
import ReportInventoryDetail from '../pages/report/inventory-detail';
import ReportStockSummary from '../pages/report/stock-summary';
import ReportFlowRecords from '../pages/report/flow-records';
import ReportReceivablesAnalysis from '../pages/report/receivables-analysis';
import ReportCashFlow from '../pages/report/cash-flow';
import { Navigate, Outlet } from 'react-router-dom';

export interface RouteConfig {
  path?: string;
  index?: boolean;
  element?: React.ReactNode;
  children?: RouteConfig[];
  meta?: RouteMeta;
}

const routeList: RouteConfig[] = [
  {
    path: '/login',
    element: <LoginPage />,
    meta: { title: '登录', hideInMenu: true },
  },
  {
    path: '/403',
    element: <ForbiddenPage />,
    meta: { title: '403', hideInMenu: true },
  },
  {
    path: '/404',
    element: <NotFoundPage />,
    meta: { title: '404', hideInMenu: true },
  },
  {
    path: '/',
    element: (
      <AuthGuard>
        <BasicLayout />
      </AuthGuard>
    ),
    meta: { title: '首页' },
    children: [
      {
        index: true,
        element: <DashboardPage />,
        meta: { title: '工作台', icon: <DashboardOutlined /> },
      },
      {
        path: 'dashboard',
        element: <DashboardPage />,
        meta: { title: '工作台', icon: <DashboardOutlined /> },
      },
      {
        path: 'purchase',
        element: <Outlet />,
        meta: { title: '采购管理', icon: <ShoppingCartOutlined /> },
        children: [
          {
            index: true,
            element: <Navigate to="/purchase/orders" replace />,
          },
          {
            path: 'orders',
            element: <PurchaseOrderListPage />,
            meta: { title: '采购单管理', icon: <ShoppingCartOutlined />, permission: 'purchase:order:view' },
          },
          {
            path: 'inbound',
            element: <InboundOrderListPage />,
            meta: { title: '入库单管理', icon: <InboxOutlined />, permission: 'inbound:order:view' },
          },
        ],
      },
      {
        path: 'inventory',
        element: <Outlet />,
        meta: { title: '库存管理', icon: <DatabaseOutlined /> },
        children: [
          {
            index: true,
            element: <Navigate to="/inventory/materials" replace />,
          },
          {
            path: 'materials',
            element: <MaterialListPage />,
            meta: { title: '饰品管理', icon: <DatabaseOutlined />, permission: 'inventory:material:view' },
          },
          {
            path: 'checks',
            element: <InventoryChecks />,
            meta: { title: '盘点管理', icon: <DatabaseOutlined />, permission: 'inventory:check:view' },
          },
        ],
      },
      {
        path: 'sale',
        element: <Outlet />,
        meta: { title: '销售管理', icon: <DollarOutlined /> },
        children: [
          {
            index: true,
            element: <Navigate to="/sale/orders" replace />,
          },
          {
            path: 'orders',
            element: <SaleOrderListPage />,
            meta: { title: '销售单管理', icon: <DollarOutlined />, permission: 'sale:order:view' },
          },
        ],
      },
      {
        path: 'finance',
        element: <Outlet />,
        meta: { title: '财务管理', icon: <BankOutlined /> },
        children: [
          {
            index: true,
            element: <Navigate to="/finance/charges" replace />,
          },
          {
            path: 'charges',
            element: <FinanceCharges />,
            meta: { title: '费用管理', permission: 'finance:charge:view' },
          },
          {
            path: 'receivables',
            element: <FinanceReceivables />,
            meta: { title: '应收账款', permission: 'finance:receivable:view' },
          },
          {
            path: 'payables',
            element: <FinancePayables />,
            meta: { title: '应付账款', permission: 'finance:payable:view' },
          },
          {
            path: 'transactions',
            element: <FinanceTransactions />,
            meta: { title: '收付流水', permission: 'finance:transaction:view' },
          },
        ],
      },
      {
        path: 'outbound',
        element: <Outlet />,
        meta: { title: '出库管理', icon: <ExportOutlined /> },
        children: [
          {
            index: true,
            element: <Navigate to="/outbound/lend" replace />,
          },
          {
            path: 'lend',
            element: <OutboundLend />,
            meta: { title: '借出归还', permission: 'outbound:lend:view' },
          },
          {
            path: 'modify',
            element: <OutboundModify />,
            meta: { title: '改款管理', permission: 'outbound:modify:view' },
          },
          {
            path: 'dispose',
            element: <OutboundDispose />,
            meta: { title: '处置管理', permission: 'outbound:dispose:view' },
          },
        ],
      },
      {
        path: 'report',
        element: <Outlet />,
        meta: { title: '统计报表', icon: <BarChartOutlined /> },
        children: [
          {
            index: true,
            element: <Navigate to="/report/sales-detail" replace />,
          },
          {
            path: 'sales-detail',
            element: <ReportSalesDetail />,
            meta: { title: '销售明细', permission: 'report:sales-detail:view' },
          },
          {
            path: 'monthly-sales',
            element: <ReportMonthlySales />,
            meta: { title: '月度销售', permission: 'report:sales-monthly:view' },
          },
          {
            path: 'sales-category',
            element: <ReportSalesCategory />,
            meta: { title: '销售分类', permission: 'report:sales-category:view' },
          },
          {
            path: 'inventory-detail',
            element: <ReportInventoryDetail />,
            meta: { title: '库存明细', permission: 'report:inventory-detail:view' },
          },
          {
            path: 'stock-summary',
            element: <ReportStockSummary />,
            meta: { title: '库存汇总', permission: 'report:inventory-summary:view' },
          },
          {
            path: 'flow-records',
            element: <ReportFlowRecords />,
            meta: { title: '流转记录', permission: 'report:flow-records:view' },
          },
          {
            path: 'receivables-analysis',
            element: <ReportReceivablesAnalysis />,
            meta: { title: '应收分析', permission: 'report:receivables-analysis:view' },
          },
          {
            path: 'cash-flow',
            element: <ReportCashFlow />,
            meta: { title: '现金流量', permission: 'report:cashflow:view' },
          },
        ],
      },
      {
        path: 'base',
        element: <Outlet />,
        meta: { title: '基础设置', icon: <AppstoreOutlined /> },
        children: [
          {
            path: 'categories',
            element: <CategoryListPage />,
            meta: { title: '分类管理', icon: <TagOutlined />, permission: 'base:category:view' },
          },
          {
            path: 'styles',
            element: <StyleListPage />,
            meta: { title: '款式管理', icon: <SkinOutlined />, permission: 'base:style:view' },
          },
          {
            path: 'vendors',
            element: <VendorListPage />,
            meta: { title: '客商管理', icon: <ContactsOutlined />, permission: 'base:vendor:view' },
          },
          {
            path: 'configs',
            element: <ConfigListPage />,
            meta: { title: '系统配置', icon: <ControlOutlined />, permission: 'base:config:view' },
          },
          {
            path: 'warehouses',
            element: <WarehouseListPage />,
            meta: { title: '仓库管理', icon: <HomeOutlined />, permission: 'base:warehouse:view' },
          },
        ],
      },
      {
        path: 'system',
        element: <Outlet />,
        meta: { title: '系统管理', icon: <SettingOutlined /> },
        children: [
          {
            path: 'roles',
            element: <RoleListPage />,
            meta: { title: '角色管理', icon: <TeamOutlined />, permission: 'system:role:view' },
          },
          {
            path: 'users',
            element: <UserListPage />,
            meta: { title: '用户管理', icon: <SafetyOutlined />, permission: 'system:user:view' },
          },
          {
            path: 'permissions',
            element: <PermissionListPage />,
            meta: { title: '权限管理', icon: <FileProtectOutlined />, permission: 'system:permission:view' },
          },
          {
            path: 'audit-logs',
            element: <AuditLogListPage />,
            meta: { title: '审计日志', icon: <AuditOutlined />, permission: 'system:audit-log:view' },
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: <NotFoundPage />,
    meta: { title: '404', hideInMenu: true },
  },
];

export default routeList;
