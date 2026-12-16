import "./style.css";
export const metadata = {
  title: "LendLoop • Community tool library",
  description: "Find a tool to borrow in your neighborhood.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
