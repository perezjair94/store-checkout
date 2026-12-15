import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { storeApi } from '../api/storeApi';
import { Product } from '../domain/types';

export interface ProductsState {
  items: Product[];
  status: 'idle' | 'loading' | 'ready' | 'failed';
  error: string | null;
}

const initialState: ProductsState = { items: [], status: 'idle', error: null };

export const fetchProducts = createAsyncThunk('products/fetch', () => storeApi.getProducts());

const productsSlice = createSlice({
  name: 'products',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchProducts.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchProducts.fulfilled, (state, action) => {
        state.status = 'ready';
        state.items = action.payload;
      })
      .addCase(fetchProducts.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message ?? 'Could not load the products';
      });
  },
});

export const productsReducer = productsSlice.reducer;
