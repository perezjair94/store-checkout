import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { TypedUseSelectorHook, useDispatch, useSelector } from 'react-redux';
import { checkoutReducer } from './checkoutSlice';
import { loadCheckout, saveCheckout } from './persistence';
import { productsReducer } from './productsSlice';

const rootReducer = combineReducers({ products: productsReducer, checkout: checkoutReducer });

export type RootState = ReturnType<typeof rootReducer>;

export const createStore = (storage: Storage = window.localStorage) => {
  const store = configureStore({
    reducer: rootReducer,
    preloadedState: { checkout: loadCheckout(storage) },
  });
  let previous = store.getState().checkout;
  store.subscribe(() => {
    const current = store.getState().checkout;
    if (current !== previous) {
      previous = current;
      saveCheckout(current, storage);
    }
  });
  return store;
};

export type AppStore = ReturnType<typeof createStore>;
export type AppDispatch = AppStore['dispatch'];

export const useAppDispatch: () => AppDispatch = useDispatch;
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;
