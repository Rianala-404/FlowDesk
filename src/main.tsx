import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import App from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    <Toaster
      position="bottom-right"
      closeButton
      toastOptions={{
        style: {
          background: "#fffdf9",
          color: "#16241d",
          border: "1px solid #e4ded1",
          borderRadius: "14px",
          boxShadow: "0 12px 40px -12px rgba(22, 36, 29, 0.25), 0 2px 6px rgba(22, 36, 29, 0.06)",
          fontFamily: '"Manrope Variable", ui-sans-serif, system-ui, sans-serif',
          fontSize: "13.5px",
        },
      }}
    />
  </>,
);
