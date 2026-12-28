/**
 * @features/landing/api/useLandingContent
 *
 * Hook React Query untuk konten halaman beranda. Data diambil dari backend
 * (CMS): teks hero, visi/misi, sapaan kalab, statistik, mitra, dan kontak
 * dari katalog pengaturan; gambar dari folder "Aset Web" di object storage;
 * struktur laboratorium dari database.
 *
 * Selama request berjalan (atau gagal), komponen memakai nilai statis di
 * `data/siteContent.ts` sebagai cadangan supaya halaman tidak pernah kosong.
 */

import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/core/api/client"
import { queryKeys } from "@/core/api/queryKeys"
import {
  BRAND_LOGO,
  KALAB,
  MAPS,
  MITRA,
  SOCIAL_LINKS,
  VISI,
} from "@/features/landing/data/siteContent"

/** Aset web yang sudah dipublish (logo, foto kalab, logo mitra, dsb.). */
export interface LandingAsset {
  id: string
  filename: string
  content_type: string | null
  size_bytes: number | null
  asset_category: string | null
  public_url: string
  created_at: string | null
}

/** Ruang milik satu unit laboratorium. */
export interface LandingRoom {
  id: string
  code: string
  name: string
  room_type: string | null
  location: string | null
  capacity: number | null
  facilities: Record<string, unknown> | null
}

/** Tenaga laboratory yang ditugaskan ke sebuah unit. */
export interface LandingPerson {
  id: string
  name: string
  email: string | null
  role: string | null
  academic_period: string | null
}

/** Unit kerja (sub-laboratorium) milik tenant. */
export interface LandingUnit {
  id: string
  code: string
  name: string
  type: string | null
  color_hex: string | null
  parent_id: string | null
  people: LandingPerson[]
  rooms: LandingRoom[]
  study_program_ids: string[]
}

/** Program studi milik tenant. */
export interface LandingProgram {
  id: string
  code: string
  name: string
  scope: string | null
  description: string | null
}

/** Kelompok prodi beserta sub-laboratoriumnya. */
export interface LandingGroup {
  id: string
  code: string
  name: string
  units: LandingUnit[]
  sub_lab_count: number
  room_count: number
  people_count: number
}

/** Agregat jumlah dari database. */
export interface LandingCounters {
  unit_count: number
  group_count: number
  sub_lab_count: number
  department_count: number
  room_count: number
  people_count: number
  program_count: number
  service_count: number
}

/** Struktur laboratorium hasil pembacaan database. */
export interface LandingLabs {
  units: LandingUnit[]
  programs: LandingProgram[]
  groups: LandingGroup[]
  stats: LandingCounters
}

/** Identitas tenant pada halaman publik. */
export interface LandingTenant {
  code: string
  slug: string
  name: string
  institution_type: string | null
  address: string | null
  phone: string | null
  email: string | null
  logo_url: string | null
}

/** Bentuk mentah respons endpoint publik. */
export interface LandingContentResponse {
  tenant: LandingTenant
  content: Record<string, unknown>
  assets: LandingAsset[]
  labs: LandingLabs
}

/** Statistik hero: label + nilai siap tampil. */
export interface LandingStat {
  label: string
  value: string
}

/** Mitra kerja sama beserta logo dari Aset Web. */
export interface LandingPartner {
  name: string
  logo: string
}

/** Tautan sosial pada section kontak. */
export interface LandingSocialLink {
  key: string
  label: string
  href: string
  handle: string
}

/** Konten landing yang sudah dinormalisasi dan siap dipakai komponen. */
export interface LandingContent {
  brand: { name: string; subtitle: string; logo: string }
  hero: {
    eyebrow: string
    title: string
    highlight: string
    subtitle: string
    ctaLabel: string
    ctaUrl: string
  }
  vision: { title: string; text: string }
  mission: { title: string; items: string[] }
  kalab: {
    name: string
    role: string
    faculty: string
    photo: string
    paragraphs: string[]
  }
  stats: LandingStat[]
  partners: { title: string; items: LandingPartner[] }
  facilities: { title: string; subtitle: string }
  contact: {
    address: string
    phone: string
    email: string
    mapEmbed: string
    mapLink: string
  }
  socialLinks: LandingSocialLink[]
}

const FALLBACK: LandingContent = {
  brand: { name: "Pintas Lab FST", subtitle: "Portal Perizinan dan Administrasi", logo: BRAND_LOGO },
  hero: {
    eyebrow: "Laboratorium Fakultas Sains dan Teknologi — UIN Sunan Ampel Surabaya",
    title: "Layanan Laboratorium Terpadu untuk Pendidikan, Penelitian, dan Pengabdian",
    highlight: "Terpadu",
    subtitle:
      "Satu portal untuk pengajuan izin, peminjaman ruang dan peralatan, pengujian sampel, hingga jadwal laboratorium — memberikan layanan yang profesional, berkualitas, dan mudah diakses.",
    ctaLabel: "Ajukan Pengajuan",
    ctaUrl: "/forms",
  },
  vision: { title: "Visi", text: VISI },
  mission: {
    title: "Misi",
    items: [
      "Mendukung penyelenggaraan dan pengelolaan laboratorium pendidikan di bidang sains dan teknologi yang unggu dan kompetitif, serta terintegrasi dengan ilmu-ilmu keislaman.",
      "Mendukung penelitian berbasis laboratorium di bidang sains dan teknologi yang relevan dengan kebutuhan masyarakat.",
      "Mendukung pelaksanaan pemberdayaan masyarakat berbasis penelitian laboratorium di bidang sains dan teknologi.",
    ],
  },
  kalab: {
    name: KALAB.name,
    role: KALAB.role,
    faculty: KALAB.faculty,
    photo: KALAB.photo,
    paragraphs: [...KALAB.paragraphs],
  },
  stats: [
    { label: "Unit Laboratorium", value: "0" },
    { label: "Sub-Laboratorium", value: "0" },
    { label: "Tenaga Laboratorium", value: "0" },
    { label: "Jenis Layanan", value: "0" },
  ],
  partners: {
    title: "Mitra Kerja Sama",
    items: MITRA.map((m) => ({ name: m.name, logo: m.logo })),
  },
  facilities: {
    title: "Struktur Laboratorium",
    subtitle:
      "Telusuri unit, sub-laboratorium, dan tenaga laboratory yang tersedia di lingkungan Fakultas Sains dan Teknologi.",
  },
  contact: {
    address:
      "Gedung Terpadu Fakultas Sains dan Teknologi, Lt. 5, UIN Sunan Ampel Surabaya",
    phone: "62 821 4076 2545",
    email: "labfst@uinsa.ac.id",
    mapEmbed: MAPS.embed,
    mapLink: MAPS.link,
  },
  socialLinks: SOCIAL_LINKS.map((s) => ({ ...s })),
}

function text(content: Record<string, unknown>, key: string, fallback: string): string {
  const value = content[key]
  if (typeof value === "string" && value.trim()) return value
  return fallback
}

function list(content: Record<string, unknown>, key: string, fallback: string[]): string[] {
  const value = content[key]
  if (!Array.isArray(value)) return fallback
  const items = value.filter((item): item is string => typeof item === "string" && !!item.trim())
  return items.length ? items : fallback
}

/** Gabungkan respons backend dengan nilai cadangan frontend. */
export function resolveLandingContent(data?: LandingContentResponse): LandingContent {
  if (!data) return FALLBACK
  const content = data.content ?? {}

  const statItems = content["landing.stats.items"]
  const stats: LandingStat[] = Array.isArray(statItems)
    ? statItems
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
        .map((item) => ({
          label: String(item.label ?? ""),
          value: String(item.value ?? "0"),
        }))
    : FALLBACK.stats

  const partnerItems = content["landing.partners.items"]
  const partners: LandingPartner[] = Array.isArray(partnerItems)
    ? partnerItems
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
        .map((item) => ({
          name: String(item.name ?? ""),
          logo: String(item.logo ?? ""),
        }))
    : FALLBACK.partners.items

  const socialItems = content["landing.social_links"]
  const socialLinks: LandingSocialLink[] = Array.isArray(socialItems)
    ? socialItems
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
        .map((item) => ({
          key: String(item.key ?? ""),
          label: String(item.label ?? ""),
          href: String(item.href ?? ""),
          handle: String(item.handle ?? ""),
        }))
        .filter((item) => !!item.key && !!item.href)
    : FALLBACK.socialLinks

  return {
    brand: {
      name: text(content, "landing.brand.name", FALLBACK.brand.name),
      subtitle: text(content, "landing.brand.subtitle", FALLBACK.brand.subtitle),
      logo: text(content, "landing.brand.logo", FALLBACK.brand.logo),
    },
    hero: {
      eyebrow: text(content, "landing.hero.eyebrow", FALLBACK.hero.eyebrow),
      title: text(content, "landing.hero.title", FALLBACK.hero.title),
      highlight: text(content, "landing.hero.highlight", FALLBACK.hero.highlight),
      subtitle: text(content, "landing.hero.subtitle", FALLBACK.hero.subtitle),
      ctaLabel: text(content, "landing.hero.cta_label", FALLBACK.hero.ctaLabel),
      ctaUrl: text(content, "landing.hero.cta_url", FALLBACK.hero.ctaUrl),
    },
    vision: {
      title: text(content, "landing.vision.title", FALLBACK.vision.title),
      text: text(content, "landing.vision.text", FALLBACK.vision.text),
    },
    mission: {
      title: text(content, "landing.mission.title", FALLBACK.mission.title),
      items: list(content, "landing.mission.items", FALLBACK.mission.items),
    },
    kalab: {
      name: text(content, "landing.kalab.name", FALLBACK.kalab.name),
      role: text(content, "landing.kalab.role", FALLBACK.kalab.role),
      faculty: text(content, "landing.kalab.faculty", FALLBACK.kalab.faculty),
      photo: text(content, "landing.kalab.photo", FALLBACK.kalab.photo),
      paragraphs: list(content, "landing.kalab.greeting", FALLBACK.kalab.paragraphs),
    },
    stats: stats.length ? stats : FALLBACK.stats,
    partners: {
      title: text(content, "landing.partners.title", FALLBACK.partners.title),
      items: partners.length ? partners : FALLBACK.partners.items,
    },
    facilities: {
      title: text(content, "landing.facilities.title", FALLBACK.facilities.title),
      subtitle: text(content, "landing.facilities.subtitle", FALLBACK.facilities.subtitle),
    },
    contact: {
      address: text(content, "landing.contact.address", FALLBACK.contact.address),
      phone: text(content, "landing.contact.phone", FALLBACK.contact.phone),
      email: text(content, "landing.contact.email", FALLBACK.contact.email),
      mapEmbed: text(content, "landing.contact.map_embed", FALLBACK.contact.mapEmbed),
      mapLink: text(content, "landing.contact.map_link", FALLBACK.contact.mapLink),
    },
    socialLinks: socialLinks.length ? socialLinks : FALLBACK.socialLinks,
  }
}

/** Hook utama: konten landing dari backend beserta struktur laboratoriumnya. */
export function useLandingContent() {
  const query = useQuery({
    queryKey: queryKeys.public.landing(),
    queryFn: async () => {
      const resp = await apiClient.get<{ data: LandingContentResponse }>("/public/landing/content")
      return resp.data.data
    },
    staleTime: 5 * 60_000,
  })

  return {
    ...query,
    content: resolveLandingContent(query.data),
    assets: query.data?.assets ?? [],
    labs: query.data?.labs,
    tenant: query.data?.tenant,
  }
}
