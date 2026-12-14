import { Router } from 'express';
import { getProductViewController, productMediaProxyController } from './controller';

export const productViewRouter = Router();

productViewRouter.post('/api/product-view', getProductViewController);
productViewRouter.get('/api/product-view/media-proxy', productMediaProxyController);
