import useAuth from '@/hooks/useAuth';
import LoginPage from '@/pages/login';
import WelcomePage from '@/pages/welcome';

export default function MainPage() {
  return useAuth().isAuthenticated ? <WelcomePage /> : <LoginPage />;
}
