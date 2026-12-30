import type { Alignment, Side } from 'driver.js';
import type { ModuleId } from './tourStorage';

export interface TourPopoverStep {
  element?: string;
  popover: {
    title: string;
    description: string;
    side?: Side;
    align?: Alignment;
  };
  /** Jika true, user dapat berinteraksi langsung (klik/ketik) dengan elemen target */
  interactive?: boolean;
  /** Override eksplisit perilaku interaksi aktif Driver.js (mis. true untuk tombol window.confirm) */
  disableActiveInteraction?: boolean;
  /** Buka sub-group sidebar tertentu sebelum menyorot */
  expandGroups?: string[];
  /** Buka drawer sidebar sementara di layar mobile */
  requiresSidebar?: boolean;
}

export interface ModulePageItem {
  dropdown: string;
  title: string;
  href: string;
  sidebarDesc: string;
  inPageSteps: TourPopoverStep[];
}

export interface OnboardingModuleConfig {
  id: ModuleId;
  title: string;
  subtitle: string;
  superAdminOnly?: boolean;
  dropdownCount: number;
  items: ModulePageItem[];
}

/** Helper step standar non-destruktif untuk halaman berbasis DataTable */
function dataTableSteps(opts: {
  title: string;
  intro: string;
  searchTip?: string;
  tableTip: string;
  actionTip?: string;
}): TourPopoverStep[] {
  const steps: TourPopoverStep[] = [
    {
      popover: {
        title: `Halaman ${opts.title}`,
        description: opts.intro,
      },
    },
  ];

  if (opts.searchTip) {
    steps.push({
      element: '[data-tour="page-search"]',
      interactive: true,
      popover: {
        title: 'Uji Coba Pencarian & Filter',
        description: opts.searchTip,
        side: 'bottom',
        align: 'start',
      },
    });
  }

  steps.push({
    element: '[data-tour="page-table"]',
    interactive: true,
    popover: {
      title: 'Area Data Utama',
      description: opts.tableTip,
      side: 'top',
      align: 'center',
    },
  });

  if (opts.actionTip) {
    steps.push({
      element: '[data-tour="btn-add"]',
      interactive: true,
      popover: {
        title: 'Tambah Data Baru',
        description: `${opts.actionTip} Anda dapat mengklik tombol ini untuk membuka form input, atau tekan Selanjutnya.`,
        side: 'bottom',
        align: 'end',
      },
    });
  }

  steps.push(
    {
      element: '[data-tour="btn-edit"]',
      interactive: true,
      popover: {
        title: 'Edit Data (Baris Pertama)',
        description:
          'Klik tombol Edit pada baris untuk melihat atau mengubah data yang sudah ada. Selama panduan, jangan simpan perubahan pada data aktif.',
        side: 'left',
        align: 'center',
      },
    },
    {
      element: '[data-tour="btn-delete"]',
      disableActiveInteraction: true,
      popover: {
        title: 'Hapus / Nonaktifkan (Peringatan)',
        description:
          'Tombol ini digunakan untuk menghapus atau menonaktifkan data baris. Mode panduan hanya untuk pengenalan — jangan konfirmasi hapus/void pada data aktif atau produksi.',
        side: 'left',
        align: 'center',
      },
    }
  );

  return steps;
}

export function getWelcomeTourSteps(isSuperAdmin: boolean): TourPopoverStep[] {
  const steps: TourPopoverStep[] = [
    {
      popover: {
        title: 'Selamat Datang di Resto-Enterprise',
        description:
          'Panduan interaktif ini dapat mengarahkan Anda langsung ke tiap halaman untuk mencoba fitur secara aman. Mari kenali area kerja utama terlebih dahulu.',
      },
    },
    {
      element: '[data-tour="sidebar"]',
      requiresSidebar: true,
      popover: {
        title: 'Navigasi Sidebar Utama',
        description:
          'Seluruh modul ERP & POS dikelompokkan dalam dropdown di sini. Saat menjalankan tur modul, dropdown akan terbuka otomatis dan mengarahkan Anda masuk ke halaman terkait.',
        side: 'right',
        align: 'start',
      },
    },
    {
      element: '[data-tour="header"]',
      popover: {
        title: 'Header, Breadcrumb & Pencarian Cepat',
        description:
          'Pantau lokasi halaman aktif dan tekan Ctrl+K (atau klik kolom cari) untuk berpindah ke menu mana saja secara instan.',
        side: 'bottom',
        align: 'center',
      },
    },
    {
      element: '[data-tour="dashboard-kpi"]',
      popover: {
        title: 'Ringkasan Dashboard Analytics',
        description:
          'Pantau total penjualan, jumlah transaksi, Purchase Order tertunda, dan shift kasir aktif secara real-time di sini.',
        side: 'bottom',
        align: 'start',
      },
    },
  ];

  if (isSuperAdmin) {
    steps.push(
      {
        element: '[data-tour="nav-group-Pengaturan Entitas"]',
        requiresSidebar: true,
        popover: {
          title: 'Setup Awal: Pengaturan Entitas (Super Admin)',
          description:
            'Sebagai Super Admin, mulailah dari cabang, brand/merk, dan hak akses user sebelum tim operasional menggunakan modul harian.',
          side: 'right',
          align: 'center',
        },
      },
      {
        element: '[data-tour="nav-group-Parameter Inventaris"]',
        requiresSidebar: true,
        popover: {
          title: 'Setup Awal: Parameter Inventaris (Super Admin)',
          description:
            'Siapkan satuan & konversi, kategori item, lokasi penyimpanan, serta master supplier sebagai pondasi stok dan resep.',
          side: 'right',
          align: 'center',
        },
      }
    );
  }

  steps.push({
    element: '[data-tour="onboarding-widget"]',
    popover: {
      title: 'Widget Onboarding Checklist',
      description: isSuperAdmin
        ? 'Klik tombol panduan di pojok kanan bawah ini untuk menjalankan 6 modul onboarding lintas halaman kapan saja.'
        : 'Klik tombol panduan di pojok kanan bawah ini untuk menjalankan 4 modul onboarding lintas halaman kapan saja.',
      side: 'top',
      align: 'end',
    },
  });

  return steps;
}

export const ONBOARDING_MODULES: OnboardingModuleConfig[] = [
  {
    id: 'entitas',
    title: 'Pengaturan Entitas',
    subtitle: 'Cabang, master brand & hak akses user',
    superAdminOnly: true,
    dropdownCount: 1,
    items: [
      {
        dropdown: 'Pengaturan Entitas',
        title: 'Daftar Cabang',
        href: '/branches',
        sidebarDesc: 'Kelola daftar outlet, alamat, kode cabang, dan status aktif perusahaan.',
        inPageSteps: dataTableSteps({
          title: 'Daftar Cabang',
          intro: 'Pusat pengelolaan seluruh outlet/cabang yang terhubung ke sistem ERP & POS.',
          searchTip: 'Coba ketik nama atau kode cabang untuk menyaring daftar secara langsung.',
          tableTip: 'Perhatikan kolom kode cabang, alamat, dan status aktif tiap outlet.',
          actionTip: 'Klik untuk melihat form tambah cabang. Selama panduan, cukup tinjau field lalu tutup/batal.',
        }),
      },
      {
        dropdown: 'Pengaturan Entitas',
        title: 'Master Brand / Merk',
        href: '/brands',
        sidebarDesc: 'Kelola merek/brand yang menaungi cabang restoran Anda.',
        inPageSteps: dataTableSteps({
          title: 'Master Brand / Merk',
          intro: 'Mengelompokkan outlet berdasarkan brand atau konsep bisnis F&B Anda.',
          searchTip: 'Coba ketik nama brand pada kolom pencarian untuk memfilter tabel.',
          tableTip: 'Daftar seluruh brand beserta informasi dan status aktifnya ditampilkan di sini.',
          actionTip: 'Anda dapat membuka form tambah brand untuk melihat isian yang diperlukan, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Pengaturan Entitas',
        title: 'Hak Akses User',
        href: '/branch-users',
        sidebarDesc: 'Atur penugasan pengguna dan role akses di masing-masing cabang.',
        inPageSteps: dataTableSteps({
          title: 'Hak Akses User',
          intro: 'Mengontrol siapa saja yang dapat mengakses cabang dan modul operasional tertentu.',
          searchTip: 'Coba cari nama user atau gunakan filter cabang/role jika tersedia.',
          tableTip: 'Tinjau relasi pengguna, role (Super Admin, Branch Manager, Kasir, dll.), dan cabang tugasnya.',
          actionTip: 'Klik tombol aksi untuk melihat form penugasan user. Jangan simpan data percobaan selama panduan.',
        }),
      },
    ],
  },
  {
    id: 'inventaris',
    title: 'Parameter Inventaris',
    subtitle: 'Satuan, kategori, lokasi gudang & supplier',
    superAdminOnly: true,
    dropdownCount: 1,
    items: [
      {
        dropdown: 'Parameter Inventaris',
        title: 'Satuan & Konversi',
        href: '/units',
        sidebarDesc: 'Definisikan satuan ukur (gram, kg, liter, pcs) untuk stok & resep.',
        inPageSteps: dataTableSteps({
          title: 'Satuan & Konversi',
          intro: 'Menjadi standar satuan pembelian, penyimpanan, hingga pemakaian bahan di resep.',
          searchTip: 'Coba cari kode atau nama satuan (mis. gr, kg, ml).',
          tableTip: 'Pastikan satuan dasar dan konversinya konsisten agar perhitungan HPP akurat.',
          actionTip: 'Coba buka form tambah satuan untuk melihat kolom input, lalu batal/tutup.',
        }),
      },
      {
        dropdown: 'Parameter Inventaris',
        title: 'Kategori Item',
        href: '/categories',
        sidebarDesc: 'Kelompokkan bahan baku dan barang untuk memudahkan pelaporan stok.',
        inPageSteps: dataTableSteps({
          title: 'Kategori Item',
          intro: 'Pengelompokan item inventaris seperti bahan segar, dry goods, kemasan, dan minuman.',
          searchTip: 'Gunakan pencarian ini untuk menemukan kategori tertentu dengan cepat.',
          tableTip: 'Struktur kategori membantu penyaringan saat stock opname dan laporan biaya.',
          actionTip: 'Klik untuk meninjau form tambah kategori, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Parameter Inventaris',
        title: 'Lokasi Penyimpanan',
        href: '/storage-locations',
        sidebarDesc: 'Atur area gudang seperti chiller, freezer, dry store, dan rak bar.',
        inPageSteps: dataTableSteps({
          title: 'Lokasi Penyimpanan',
          intro: 'Memetakan tempat penyimpanan fisik agar pelacakan batch & stok lebih rapi.',
          searchTip: 'Coba ketik nama lokasi penyimpanan untuk memfilter tabel.',
          tableTip: 'Lihat daftar lokasi penyimpanan per cabang beserta status aktifnya.',
          actionTip: 'Tinjau form tambah lokasi bila diperlukan, lalu tutup kembali.',
        }),
      },
      {
        dropdown: 'Parameter Inventaris',
        title: 'Master Supplier',
        href: '/suppliers',
        sidebarDesc: 'Simpan data pemasok untuk pembuatan Purchase Order (PO) & hutang (AP).',
        inPageSteps: dataTableSteps({
          title: 'Master Supplier',
          intro: 'Basis data vendor pemasok bahan baku lengkap dengan kontak dan termin pembayaran.',
          searchTip: 'Coba cari nama supplier atau kontak pemasok.',
          tableTip: 'Data di tabel ini otomatis terhubung ke modul PO, GR, dan Hutang Supplier (AP).',
          actionTip: 'Klik untuk melihat field pendaftaran supplier baru, lalu tutup tanpa menyimpan.',
        }),
      },
    ],
  },
  {
    id: 'produk',
    title: 'Produk, Menu & Resep',
    subtitle: '2 dropdown • 6 halaman (SKU, menu, topping, paket & resep)',
    dropdownCount: 2,
    items: [
      {
        dropdown: 'Master Barang (SKU)',
        title: 'SKU Item Global',
        href: '/items',
        sidebarDesc: 'Master bahan baku & barang lintas cabang.',
        inPageSteps: dataTableSteps({
          title: 'SKU Item Global',
          intro: 'Katalog pusat seluruh bahan baku, barang setengah jadi, dan produk yang dikelola stoknya.',
          searchTip: 'Coba ketik nama/kode SKU untuk melihat tabel tersaring secara otomatis.',
          tableTip: 'Perhatikan kolom kode SKU, kategori, satuan, dan status aktif.',
          actionTip: 'Klik untuk membuka form tambah SKU dan meninjau field-nya, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Master Barang (SKU)',
        title: 'Setting Item per Cabang',
        href: '/branch-items',
        sidebarDesc: 'Atur harga beli, stok minimum & status aktif item per outlet.',
        inPageSteps: dataTableSteps({
          title: 'Setting Item per Cabang',
          intro: 'Menyesuaikan parameter stok dan biaya item khusus untuk tiap cabang.',
          searchTip: 'Coba gunakan pencarian atau filter cabang untuk melihat pengaturan item tertentu.',
          tableTip: 'Kolom stok minimum dan harga cabang menentukan peringatan restock dan costing outlet.',
          actionTip: 'Buka form/edit untuk melihat detail pengaturan cabang, lalu batalkan agar tidak mengubah data asli.',
        }),
      },
      {
        dropdown: 'Engineering Menu POS',
        title: 'Daftar Menu Penjualan',
        href: '/menu-items',
        sidebarDesc: 'Katalog makanan & minuman yang tampil di POS, QR Order, dan Kiosk.',
        inPageSteps: dataTableSteps({
          title: 'Daftar Menu Penjualan',
          intro: 'Seluruh produk siap jual yang terintegrasi ke Kasir POS dan QR Self-Order.',
          searchTip: 'Coba ketik nama menu untuk menguji pencarian katalog secara langsung.',
          tableTip: 'Tinjau harga jual, kode menu, dan status ketersediaan setiap item.',
          actionTip: 'Klik untuk meninjau form menu baru. Selama panduan, cukup lihat field lalu tutup.',
        }),
      },
      {
        dropdown: 'Engineering Menu POS',
        title: 'Menu Extras / Topping',
        href: '/menu-extras',
        sidebarDesc: 'Modifier, level, dan tambahan topping berbayar atau gratis.',
        inPageSteps: dataTableSteps({
          title: 'Menu Extras / Topping',
          intro: 'Opsi tambahan yang dapat dipilih pelanggan saat memesan menu di POS atau QR Order.',
          searchTip: 'Coba cari nama topping/modifier pada kolom pencarian.',
          tableTip: 'Perhatikan harga tambahan dan status aktif masing-masing extra.',
          actionTip: 'Klik untuk melihat form tambah extra, lalu batal/tutup.',
        }),
      },
      {
        dropdown: 'Engineering Menu POS',
        title: 'Paket Combo / Bundling',
        href: '/menu-packages',
        sidebarDesc: 'Gabungkan beberapa menu dalam satu harga paket hemat.',
        inPageSteps: dataTableSteps({
          title: 'Paket Combo / Bundling',
          intro: 'Mengemas kombinasi makanan dan minuman ke dalam satu paket promosi.',
          searchTip: 'Coba ketik nama paket combo di kolom pencarian.',
          tableTip: 'Periksa harga paket dan komponen menu penyusunnya di tabel ini.',
          actionTip: 'Buka form tambah paket untuk memahami cara memilih item penyusun, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Engineering Menu POS',
        title: 'Resep & BOM (Costing)',
        href: '/recipes',
        sidebarDesc: 'Komposisi bahan baku per porsi untuk HPP & pemotongan stok otomatis.',
        inPageSteps: dataTableSteps({
          title: 'Resep & BOM (Costing)',
          intro: 'Menghubungkan menu penjualan dengan bahan baku agar HPP (food cost) dan pemotongan stok berjalan otomatis.',
          searchTip: 'Coba cari nama menu yang ingin diperiksa resep/BOM-nya.',
          tableTip: 'Tinjau daftar resep beserta estimasi biaya bahan per porsi.',
          actionTip: 'Klik untuk melihat form penyusunan resep, lalu tutup tanpa menyimpan data percobaan.',
        }),
      },
    ],
  },
  {
    id: 'logistik',
    title: 'Logistik & Stok',
    subtitle: '3 dropdown • 8 halaman (PO, GR, transfer, CK, FEFO & opname)',
    dropdownCount: 3,
    items: [
      {
        dropdown: 'Pengadaan (Procurement)',
        title: 'Purchase Order (PO)',
        href: '/purchase-orders',
        sidebarDesc: 'Buat pesanan pembelian bahan baku ke supplier.',
        inPageSteps: dataTableSteps({
          title: 'Purchase Order (PO)',
          intro: 'Dokumen resmi pesanan pembelian bahan baku ke pemasok.',
          searchTip: 'Coba cari nomor PO atau nama supplier untuk menyaring transaksi.',
          tableTip: 'Pantau status PO (Draft, Pending, Approved, Received) dan nilai pembeliannya.',
          actionTip: 'Klik untuk meninjau form pembuatan PO, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Pengadaan (Procurement)',
        title: 'Penerimaan Barang (GR)',
        href: '/goods-receipts',
        sidebarDesc: 'Verifikasi barang masuk dari PO untuk menambah stok.',
        inPageSteps: dataTableSteps({
          title: 'Penerimaan Barang (GR)',
          intro: 'Mencatat fisik barang yang diterima dari supplier berdasarkan PO agar stok bertambah akurat.',
          searchTip: 'Coba cari nomor dokumen GR atau referensi PO.',
          tableTip: 'Perhatikan jumlah diterima, tanggal kedaluwarsa batch, dan status penerimaan.',
          actionTip: 'Tinjau form GR baru untuk melihat proses pencatatan barang masuk, lalu batal/tutup.',
        }),
      },
      {
        dropdown: 'Mutasi & Produksi',
        title: 'Transfer Antar Cabang',
        href: '/transfer-orders',
        sidebarDesc: 'Mutasi dan pengiriman stok antar outlet atau gudang.',
        inPageSteps: dataTableSteps({
          title: 'Transfer Antar Cabang',
          intro: 'Mengatur pengiriman stok dari gudang pusat/outlet asal ke outlet tujuan.',
          searchTip: 'Coba cari nomor transfer atau nama cabang terkait.',
          tableTip: 'Pantau status pengiriman dan konfirmasi penerimaan di cabang tujuan.',
          actionTip: 'Klik untuk melihat form transfer baru tanpa menyimpan data percobaan.',
        }),
      },
      {
        dropdown: 'Mutasi & Produksi',
        title: 'Produksi Central Kitchen',
        href: '/production-orders',
        sidebarDesc: 'Proses olah bahan mentah menjadi barang setengah jadi/produk CK.',
        inPageSteps: dataTableSteps({
          title: 'Produksi Central Kitchen',
          intro: 'Mencatat konversi bahan baku mentah menjadi hasil olahan Central Kitchen.',
          searchTip: 'Coba cari nomor perintah produksi atau nama produk.',
          tableTip: 'Lihat status produksi, jumlah output, dan tanggal proses.',
          actionTip: 'Buka form produksi untuk melihat alur inputnya, lalu tutup kembali.',
        }),
      },
      {
        dropdown: 'Kontrol & Audit Stok',
        title: 'Batch Stok FEFO',
        href: '/stock-batches',
        sidebarDesc: 'Pantau masa simpan (First Expired, First Out) per batch.',
        inPageSteps: dataTableSteps({
          title: 'Batch Stok FEFO',
          intro: 'Memantau stok per batch beserta tanggal kedaluwarsa agar bahan terlama dipakai lebih dulu.',
          searchTip: 'Coba cari nama bahan atau kode batch.',
          tableTip: 'Perhatikan indikator sisa kuantitas dan tanggal expired tiap batch.',
        }),
      },
      {
        dropdown: 'Kontrol & Audit Stok',
        title: 'Pergerakan Stok (Ledger)',
        href: '/stock-movements',
        sidebarDesc: 'Kartu stok historis seluruh transaksi keluar/masuk.',
        inPageSteps: dataTableSteps({
          title: 'Pergerakan Stok (Ledger)',
          intro: 'Audit trail lengkap (read-only) untuk menelusuri seluruh pergerakan masuk dan keluar stok.',
          searchTip: 'Coba cari nama SKU atau jenis transaksi untuk menelusuri riwayat stok.',
          tableTip: 'Setiap baris menunjukkan sumber transaksi, perubahan qty, dan saldo stok.',
        }),
      },
      {
        dropdown: 'Kontrol & Audit Stok',
        title: 'Pencatatan Waste / Susut',
        href: '/waste-logs',
        sidebarDesc: 'Catat bahan rusak, kadaluarsa, atau susut operasional.',
        inPageSteps: dataTableSteps({
          title: 'Pencatatan Waste / Susut',
          intro: 'Mengontrol kehilangan stok akibat rusak, tumpah, atau kedaluwarsa.',
          searchTip: 'Coba cari item atau alasan waste di kolom pencarian.',
          tableTip: 'Tinjau catatan jumlah susut, tanggal, dan estimasi nilai kerugian.',
          actionTip: 'Klik untuk melihat form pencatatan waste, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Kontrol & Audit Stok',
        title: 'Stock Opname',
        href: '/stock-counts',
        sidebarDesc: 'Audit fisik berkala untuk mencocokkan stok sistem & aktual.',
        inPageSteps: dataTableSteps({
          title: 'Stock Opname',
          intro: 'Menyesuaikan saldo stok sistem dengan hasil penghitungan fisik di gudang/outlet.',
          searchTip: 'Coba cari nomor dokumen opname atau cabang.',
          tableTip: 'Lihat status opname dan selisih antara stok sistem dengan stok fisik.',
          actionTip: 'Tinjau form opname baru untuk melihat proses audit, lalu tutup kembali.',
        }),
      },
    ],
  },
  {
    id: 'pos',
    title: 'Operasional POS',
    subtitle: '2 dropdown • 7 halaman (meja, station, diskon, shift & order)',
    dropdownCount: 2,
    items: [
      {
        dropdown: 'Front-of-House Setup',
        title: 'Layout Meja & Denah',
        href: '/floors-tables',
        sidebarDesc: 'Atur lantai, nomor meja, kapasitas tamu, dan QR meja.',
        inPageSteps: dataTableSteps({
          title: 'Layout Meja & Denah',
          intro: 'Konfigurasi area lantai dan daftar meja yang digunakan di POS serta QR Self-Order.',
          searchTip: 'Coba cari nomor meja atau nama lantai.',
          tableTip: 'Perhatikan kapasitas, status meja (Available/Occupied/Cleaning), dan identitas QR.',
          actionTip: 'Tinjau form tambah lantai/meja tanpa menyimpan data percobaan.',
        }),
      },
      {
        dropdown: 'Front-of-House Setup',
        title: 'Station Dapur & Printer',
        href: '/stations',
        sidebarDesc: 'Konfigurasi station kitchen/bar dan tujuan cetak checker.',
        inPageSteps: dataTableSteps({
          title: 'Station Dapur & Printer',
          intro: 'Menentukan pembagian pesanan ke layar KDS atau printer checker (Kitchen/Bar).',
          searchTip: 'Coba cari nama station atau kode printer.',
          tableTip: 'Periksa mapping station dan status aktif tiap perangkat.',
          actionTip: 'Buka form tambah station untuk melihat pengaturannya, lalu tutup kembali.',
        }),
      },
      {
        dropdown: 'Front-of-House Setup',
        title: 'Mode Penjualan (Sales Mode)',
        href: '/sales-modes',
        sidebarDesc: 'Skema kanal Dine-In, Takeaway, GoFood, GrabFood, dll.',
        inPageSteps: dataTableSteps({
          title: 'Mode Penjualan',
          intro: 'Mengatur jenis layanan dan penyesuaian harga/biaya per kanal penjualan.',
          searchTip: 'Coba ketik nama mode penjualan untuk menyaring daftar.',
          tableTip: 'Lihat daftar mode penjualan aktif yang muncul di layar Kasir POS.',
          actionTip: 'Klik untuk meninjau form mode penjualan baru, lalu batal/tutup.',
        }),
      },
      {
        dropdown: 'Front-of-House Setup',
        title: 'Alasan Pembatalan (Void)',
        href: '/cancel-reasons',
        sidebarDesc: 'Master alasan resmi untuk kontrol audit void item/order.',
        inPageSteps: dataTableSteps({
          title: 'Alasan Pembatalan (Void)',
          intro: 'Standarisasi alasan void agar pengawasan selisih dan fraud di kasir lebih rapi.',
          searchTip: 'Coba cari deskripsi alasan pembatalan.',
          tableTip: 'Daftar alasan resmi ini wajib dipilih staf saat melakukan void pesanan.',
          actionTip: 'Tinjau form tambah alasan void tanpa menyimpan data percobaan.',
        }),
      },
      {
        dropdown: 'Front-of-House Setup',
        title: 'Manajemen Diskon',
        href: '/discounts',
        sidebarDesc: 'Pengaturan promo, voucher, dan potongan transaksi.',
        inPageSteps: dataTableSteps({
          title: 'Manajemen Diskon',
          intro: 'Mengelola promo persentase maupun nominal untuk digunakan di kasir.',
          searchTip: 'Coba cari nama atau kode promo.',
          tableTip: 'Periksa nilai potongan, masa berlaku, dan status aktif promo.',
          actionTip: 'Klik untuk melihat form diskon baru, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Transaksi & Kasir',
        title: 'Register Shift Kasir',
        href: '/shifts',
        sidebarDesc: 'Monitoring buka/tutup shift dan selisih kas kasir.',
        inPageSteps: dataTableSteps({
          title: 'Register Shift Kasir',
          intro: 'Memantau modal awal, setoran akhir, dan selisih kas pada setiap pergantian shift.',
          searchTip: 'Coba cari nama kasir atau filter berdasarkan status shift.',
          tableTip: 'Tinjau status shift (Open/Closed), waktu buka/tutup, dan ringkasan kas.',
        }),
      },
      {
        dropdown: 'Transaksi & Kasir',
        title: 'Riwayat Transaksi Order',
        href: '/orders',
        sidebarDesc: 'Arsip struk, status pembayaran, dan detail pesanan.',
        inPageSteps: dataTableSteps({
          title: 'Riwayat Transaksi Order',
          intro: 'Arsip seluruh pesanan dari Kasir POS, QR Order, dan Kiosk.',
          searchTip: 'Coba ketik nomor order untuk melacak struk tertentu.',
          tableTip: 'Lihat nomor order, cabang, sales mode, status pembayaran, dan grand total.',
        }),
      },
    ],
  },
  {
    id: 'keuangan',
    title: 'Keuangan & Akuntansi',
    subtitle: '1 dropdown • 6 halaman (COA, cost center, jurnal, AP, AR & petty cash)',
    dropdownCount: 1,
    items: [
      {
        dropdown: 'Buku Besar & Kas',
        title: 'Chart of Accounts (COA)',
        href: '/chart-of-accounts',
        sidebarDesc: 'Daftar kode akun perkiraan pembukuan.',
        inPageSteps: dataTableSteps({
          title: 'Chart of Accounts (COA)',
          intro: 'Struktur kode akun akuntansi untuk pengelompokan aset, kewajiban, pendapatan, dan beban.',
          searchTip: 'Coba cari kode atau nama akun pada kolom pencarian.',
          tableTip: 'Periksa tipe akun, saldo normal, dan status aktif tiap kode akun.',
          actionTip: 'Tinjau form tambah akun baru, lalu tutup tanpa menyimpan.',
        }),
      },
      {
        dropdown: 'Buku Besar & Kas',
        title: 'Cost Center (Pusat Biaya)',
        href: '/cost-centers',
        sidebarDesc: 'Pengelompokan beban per unit/departemen.',
        inPageSteps: dataTableSteps({
          title: 'Cost Center',
          intro: 'Membantu analisis biaya dan profitabilitas per departemen atau cabang.',
          searchTip: 'Coba cari nama atau kode cost center.',
          tableTip: 'Daftar seluruh pusat biaya yang dapat ditautkan ke jurnal & pengeluaran.',
          actionTip: 'Klik untuk melihat form tambah cost center, lalu tutup kembali.',
        }),
      },
      {
        dropdown: 'Buku Besar & Kas',
        title: 'Jurnal Umum',
        href: '/journals',
        sidebarDesc: 'Pencatatan transaksi double-entry (debit & kredit).',
        inPageSteps: dataTableSteps({
          title: 'Jurnal Umum',
          intro: 'Buku besar pencatatan transaksi debit dan kredit yang seimbang.',
          searchTip: 'Coba cari nomor jurnal atau keterangan transaksi.',
          tableTip: 'Perhatikan tanggal posting, total debit/kredit, dan status jurnal.',
          actionTip: 'Tinjau form jurnal baru tanpa menyimpan data percobaan.',
        }),
      },
      {
        dropdown: 'Buku Besar & Kas',
        title: 'Hutang Supplier (AP)',
        href: '/accounts-payable',
        sidebarDesc: 'Pelacakan tagihan dan jatuh tempo pembayaran pemasok.',
        inPageSteps: dataTableSteps({
          title: 'Hutang Supplier (AP)',
          intro: 'Memantau kewajiban pembayaran kepada pemasok dari transaksi pembelian.',
          searchTip: 'Coba cari nama supplier atau nomor tagihan.',
          tableTip: 'Perhatikan tanggal jatuh tempo, sisa hutang, dan status pelunasan.',
        }),
      },
      {
        dropdown: 'Buku Besar & Kas',
        title: 'Piutang Aggregator (AR)',
        href: '/accounts-receivable',
        sidebarDesc: 'Rekonsiliasi pencairan GoFood, GrabFood, ShopeeFood & EDC.',
        inPageSteps: dataTableSteps({
          title: 'Piutang Aggregator (AR)',
          intro: 'Merekonsiliasi dana penjualan non-tunai dari aplikasi pesan-antar dan mesin EDC.',
          searchTip: 'Coba cari nama kanal/aggregator atau nomor referensi.',
          tableTip: 'Pantau nilai piutang, potongan komisi, dan status pencairan dana.',
        }),
      },
      {
        dropdown: 'Buku Besar & Kas',
        title: 'Kas Kecil (Petty Cash)',
        href: '/petty-cash',
        sidebarDesc: 'Pencatatan pengeluaran/pemasukan kas operasional harian.',
        inPageSteps: dataTableSteps({
          title: 'Kas Kecil (Petty Cash)',
          intro: 'Mengelola uang kas operasional harian di outlet secara transparan.',
          searchTip: 'Coba cari keterangan pengeluaran atau kategori kas kecil.',
          tableTip: 'Tinjau riwayat kas masuk/keluar beserta saldo berjalan.',
          actionTip: 'Klik untuk melihat form pencatatan kas kecil, lalu tutup tanpa menyimpan.',
        }),
      },
    ],
  },
];

export function getVisibleModules(isSuperAdmin: boolean): OnboardingModuleConfig[] {
  return ONBOARDING_MODULES.filter((m) => (m.superAdminOnly ? isSuperAdmin : true));
}

export function getModuleConfig(moduleId: ModuleId): OnboardingModuleConfig | undefined {
  return ONBOARDING_MODULES.find((m) => m.id === moduleId);
}
