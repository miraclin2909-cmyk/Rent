"use client";

import { useRef, useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export function PasswordInput({ className = "input-field", ...props }: PasswordInputProps) {
  const [showPassword, setShowPassword] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
      className="relative"
      data-password-field=""
      data-pw-visible={showPassword ? "true" : "false"}
    >
      <input
        {...props}
        ref={inputRef}
        type={showPassword ? "text" : "password"}
        className={`${className} !pr-11`}
      />
      <button
        type="button"
        data-password-toggle=""
        aria-label={showPassword ? "Hide password" : "Show password"}
        aria-pressed={showPassword}
        title={showPassword ? "Hide password" : "Show password"}
        onMouseDown={(e) => {
          // Keep input focus and cursor position steady when toggling visibility
          e.preventDefault();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setShowPassword((prev) => {
            const next = !prev;
            if (inputRef.current) {
              inputRef.current.type = next ? "text" : "password";
            }
            return next;
          });
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 flex h-8 w-8 items-center justify-center rounded-md text-[#3d594c] hover:bg-black/5 hover:text-[#0b2e22] focus:outline-none focus:ring-2 focus:ring-[#5fd194] cursor-pointer select-none"
      >
        <Eye className="w-4 h-4 pw-icon-show pointer-events-none" />
        <EyeOff className="w-4 h-4 pw-icon-hide pointer-events-none" />
      </button>
    </div>
  );
}
