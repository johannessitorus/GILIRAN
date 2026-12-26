export const accountHeadings = {
  daftar: 'Daftarkan usaha',
  'lupa-sandi': 'Lupa kata sandi',
  'verify-owner': 'Aktifkan akun Owner',
  'accept-invite': 'Terima undangan',
  'reset-password': 'Buat kata sandi baru',
}
export type AccountPage = keyof typeof accountHeadings

export function isAccountPage(value: string): value is AccountPage {
  return Object.hasOwn(accountHeadings, value)
}
