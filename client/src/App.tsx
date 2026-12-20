import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import PointOfSale from "./pages/HomePOS";
import { useAuth } from "@/_core/hooks/useAuth";

function Router() {
  // make sure to consider if you need authentication for certain routes
  const PosInterface = () => <PointOfSale mode="pos" />;
  function Administration() {
    const { loading, user } = useAuth({ redirectOnUnauthenticated: true });
    if (loading || !user) {
      return <main dir="rtl" style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#68756f" }}>جارٍ التحقق من حساب الإدارة…</main>;
    }
    if (user.role !== "admin") {
      return <main dir="rtl" style={{ minHeight: "100vh", display: "grid", placeItems: "center", color: "#68756f" }}>لا تملك صلاحية دخول لوحة إدارة المطعم.</main>;
    }
    return <PointOfSale mode="admin" />;
  }
  return (
    <Switch>
      <Route path={"/pos"} component={PosInterface} />
      <Route path={"/admin"} component={Administration} />
      <Route path={"/"} component={Home} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider
        defaultTheme="light"
        // switchable
      >
        <TooltipProvider>
          <Toaster />
          <Router />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
