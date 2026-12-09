export class AppError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}
export const badRequest = (m = 'Requisição inválida.') => new AppError(400, 'bad_request', m);
export const unauthorized = (m = 'Não autenticado.') => new AppError(401, 'unauthorized', m);
export const forbidden = (m = 'Sem permissão para esta ação.') => new AppError(403, 'forbidden', m);
export const notFound = (m = 'Recurso não encontrado.') => new AppError(404, 'not_found', m);
export const conflict = (m = 'Conflito de dados.') => new AppError(409, 'conflict', m);
