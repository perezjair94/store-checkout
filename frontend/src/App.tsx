import { useEffect } from 'react';
import { CheckoutModal } from './components/CheckoutModal';
import { Header } from './components/Header';
import { ProductPage } from './components/ProductPage';
import { StatusScreen } from './components/StatusScreen';
import { SummaryBackdrop } from './components/SummaryBackdrop';
import { useAppDispatch, useAppSelector } from './store';
import { resumeCheckout } from './store/checkoutSlice';
import { fetchProducts } from './store/productsSlice';

export function App() {
  const dispatch = useAppDispatch();
  const step = useAppSelector((state) => state.checkout.step);

  useEffect(() => {
    void dispatch(fetchProducts());
    void dispatch(resumeCheckout());
  }, [dispatch]);

  return (
    <>
      <Header />
      <main>{step === 'STATUS' ? <StatusScreen /> : <ProductPage />}</main>
      {step === 'DETAILS' && <CheckoutModal />}
      {step === 'SUMMARY' && <SummaryBackdrop />}
    </>
  );
}
