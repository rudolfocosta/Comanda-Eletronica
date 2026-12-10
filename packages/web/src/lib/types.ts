export type Role = 'admin' | 'garcom' | 'cozinha' | 'entregador';

export interface User {
  id: number;
  name: string;
  role: Role;
}

export interface Product {
  id: number;
  name: string;
  description: string;
  category: string;
  categoryId: number | null;
  priceCents: number;
  active: boolean;
}

export interface Category {
  id: number;
  name: string;
  active: boolean;
}

export interface Customer {
  id: number;
  name: string;
  phone: string;
  address: string;
  complement: string;
}

export type OrderType = 'local' | 'balcao' | 'delivery';
export type OrderStatus = 'aberto' | 'em_preparo' | 'pronto' | 'entregue' | 'finalizado' | 'cancelado';
export type PaymentMethod = 'dinheiro' | 'cartao' | 'pix';

export interface OrderItem {
  id: number;
  productId: number;
  quantity: number;
  unitPriceCents: number;
  note: string;
  productName: string;
}

export interface Order {
  id: number;
  customerId: number | null;
  customerName: string;
  waiterId: number;
  tableNumber: number | null;
  type: OrderType;
  status: OrderStatus;
  paymentMethod: PaymentMethod | null;
  subtotalCents: number;
  discountCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  changeCents: number;
  note: string;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

export interface DeliveryEntry {
  orderId: number;
  type: string;
  status: OrderStatus;
  totalCents: number;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  complement: string | null;
  createdAt: string;
}
