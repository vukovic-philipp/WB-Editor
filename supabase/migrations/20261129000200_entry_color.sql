-- Optional colour tint for cards, and the background tint of a board (a 6-digit hex like #3e63dd).
alter table public.entry add column if not exists color text
  check (color is null or color ~* '^#[0-9a-f]{6}$');
