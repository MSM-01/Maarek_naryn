import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import Toast from './components/Toast';
import Splash from './components/Splash';
import InstallPrompt from './components/InstallPrompt';
import MenuPage from './pages/MenuPage';
import CartPage from './pages/CartPage';
import ReceiptPage from './pages/ReceiptPage';
import NotFoundPage from './pages/NotFoundPage';
import AdminPage from './pages/AdminPage';
import BookingPage from './pages/BookingPage';
import LoginPage from './pages/LoginPage';
import StaffPage from './pages/StaffPage';
import WaiterOrderPage from './pages/WaiterOrderPage';
import CardsPage from './pages/CardsPage';
import BookPage from './pages/BookPage';
import OrdersPage from './pages/OrdersPage';
import ReviewPage from './pages/ReviewPage';
import { rememberTableFromUrl } from './lib/tableParam';
import { useAppearance } from './store/appearance';

/** Главная страница: вид (карточки / книжка / список) выбирает администратор во вкладке «Вид». */
function HomePage() {
  const view = useAppearance((s) => s.appearance.homeView);
  if (view === 'cards') return <CardsPage />;
  if (view === 'book') return <BookPage />;
  return <MenuPage />;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const loadAppearance = useAppearance((s) => s.load);

  useEffect(() => {
    void loadAppearance();
  }, [loadAppearance]);
  const location = useLocation();
  const isAdminPage = location.pathname.startsWith('/admin') || location.pathname.startsWith('/staff');

  useEffect(() => {
    rememberTableFromUrl(location.search);
  }, [location.search]);

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 700);
    return () => window.clearTimeout(timer);
  }, []);

  // Прокрутка вверх при переходе на другую страницу (кроме якорей главной).
  useEffect(() => {
    if (location.pathname !== '/') window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      <Splash visible={!ready} />
      <div className="flex min-h-screen flex-col">
        {!isAdminPage && <Header />}
        <main key={location.pathname} className="page-enter mx-auto w-full max-w-6xl flex-1">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/classic" element={<MenuPage />} />
            <Route path="/cards" element={<CardsPage />} />
            <Route path="/book" element={<BookPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/booking" element={<BookingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/staff" element={<StaffPage />} />
            <Route path="/order" element={<WaiterOrderPage />} />
            <Route path="/waiter-order" element={<WaiterOrderPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/receipt" element={<ReceiptPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>
        {!isAdminPage && <Footer />}
        {!isAdminPage && <InstallPrompt />}
      </div>
      <Toast />
    </>
  );
}
