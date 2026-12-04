/**
 * useAcademicLabStore
 * -------------------
 * Backward-compatible facade di atas API hooks.
 * Pages pakai hook ini seperti biasa — semua state + CRUD
 * sekarang lewat backend Go Fiber, bukan localStorage.
 *
 * Tipe LabItem/ProdiItem/FacultyItem yang di-export di-extend dengan
 * alias turunan (prodiId, headOfLab, faculty) supaya halaman lama yang
 * pakai nama field camelCase / Indonesia tidak perlu diubah.
 *
 * Server-side pagination: hook menerima `params` (page, page_size) yang
 * hanya diterapkan ke primary query (study programs). Faculties &
 * laboratories di-fetch dengan page_size besar (200) supaya lookup
 * nama faculty/prodi di dropdown CRUD selalu lengkap, tidak peduli
 * halaman aktif mana pun user berada di tabel utama.
 */

import { useMemo } from "react"
import type {
  Faculty,
  Laboratory,
  PageQuery,
  StudyProgram,
} from "@/api/endpoints/api.service"
import {
  useCreateFaculty,
  useCreateLaboratory,
  useCreateStudyProgram,
  useDeleteFaculty,
  useDeleteLaboratory,
  useDeleteStudyProgram,
  useFaculties,
  useLaboratories,
  useStudyPrograms,
  useUpdateFaculty,
  useUpdateLaboratory,
  useUpdateStudyProgram,
} from "@/api/hooks"

export type FacultyItem = Faculty
export type ProdiItem = StudyProgram & { faculty?: string }

// Tipe Lab yang dikenal UI: gabung field Go + alias untuk konsistensi lama.
// BE tidak menyimpan `head_id` / `faculty_id` di tabel lab — di-derive dari
// `study_program_id` (FK ke study_programs) dan lookup `laboratory_staff_profiles`.
export type LabItem = Omit<Laboratory, "faculty_id" | "head_id"> & {
  prodiId?: string | null
  studyProgramId?: string | null
  code: string
  name: string
  faculty?: string
}

const FULL_LOOKUP_PAGE = { page: 1, page_size: 200 } as const

export function useAcademicLabStore(params?: PageQuery) {
  // Faculties & labs SELALU pakai page_size besar agar lookup nama lengkap
  // untuk dropdown CRUD tidak terpotong oleh pagination tabel utama.
  const facultiesQ = useFaculties(FULL_LOOKUP_PAGE)
  const labsQ = useLaboratories(FULL_LOOKUP_PAGE)
  const studyProgramsQ = useStudyPrograms(params)

  const createFaculty = useCreateFaculty()
  const updateFaculty = useUpdateFaculty()
  const deleteFaculty = useDeleteFaculty()

  const createProdi = useCreateStudyProgram()
  const updateProdi = useUpdateStudyProgram()
  const deleteProdi = useDeleteStudyProgram()

  const createLab = useCreateLaboratory()
  const updateLab = useUpdateLaboratory()
  const deleteLab = useDeleteLaboratory()

  return useMemo(() => {
    const facultyList = facultiesQ.data?.data ?? []
    const studyProgramList = studyProgramsQ.data?.data ?? []
    const labRows = labsQ.data?.data ?? []

    const facultyById = Object.fromEntries(facultyList.map((f) => [f.id, f]))
    const prodiById = Object.fromEntries(studyProgramList.map((p) => [p.id, p]))

    const prodiWithFaculty: ProdiItem[] = studyProgramList.map((p) => ({
      ...p,
      faculty: (p.faculty_id && facultyById[p.faculty_id]?.name) || "",
    }))

    const labList: LabItem[] = labRows.map((l) => ({
      ...l,
      studyProgramId: l.study_program_id ?? null,
      prodiId: l.study_program_id ?? null, // alias backward-compat
      faculty:
        l.faculty_name ??
        (l.study_program_id && prodiById[l.study_program_id]?.faculty_id
          ? facultyById[prodiById[l.study_program_id].faculty_id!]?.name
          : ""),
    }))

    function findFacultyIdByName(name?: string): string | null {
      if (!name) return null
      const fid = Object.keys(facultyById).find((k) => facultyById[k].name === name)
      return fid ?? null
    }

    // Total dari union 3 endpoint — fallback ke panjang halaman saat ini
    // bila server tidak kirim meta. Pakai nilai terbesar dari ketiganya
    // karena FacultiesProdiPage adalah page gabungan, dan user
    // menavigasi ke halaman yang sama di tiga tabel terpisah.
    return {
      // Data
      facultyList,
      prodiList: prodiWithFaculty,
      labList,
      total:
        Math.max(
          facultiesQ.data?.total ?? 0,
          studyProgramsQ.data?.total ?? 0,
          labsQ.data?.total ?? 0,
        ) || facultyList.length,
      totalPage:
        Math.max(
          facultiesQ.data?.totalPage ?? 0,
          studyProgramsQ.data?.totalPage ?? 0,
          labsQ.data?.totalPage ?? 0,
        ) || 1,
      isLoading:
        facultiesQ.isLoading ||
        studyProgramsQ.isLoading ||
        labsQ.isLoading,
      isError:
        facultiesQ.isError || studyProgramsQ.isError || labsQ.isError,
      refetch: () => {
        facultiesQ.refetch()
        studyProgramsQ.refetch()
        labsQ.refetch()
      },

      // Faculty
      addFaculty: (data: Omit<FacultyItem, "id">) => createFaculty.mutateAsync(data),
      updateFaculty: (id: string, data: Partial<FacultyItem>) => updateFaculty.mutateAsync({ id, data }),
      deleteFaculty: (id: string) => deleteFaculty.mutateAsync(id),

      // Study program — form kirim `faculty` sebagai nama, kita terjemahkan ke faculty_id.
      addProdi: (data: Omit<ProdiItem, "id">) => {
        const fid = findFacultyIdByName(data.faculty)
        if (!fid) {
          throw new Error(
            `Fakultas "${data.faculty}" tidak ditemukan. Pastikan fakultas sudah dibuat dan berada di halaman yang sama.`,
          )
        }
        const { faculty: _ignored, ...rest } = data
        return createProdi.mutateAsync({ ...rest, faculty_id: fid })
      },
      updateProdi: (id: string, data: Partial<ProdiItem>) => {
        const merged = { ...prodiById[id], ...data } as ProdiItem
        if (data.faculty !== undefined && !findFacultyIdByName(data.faculty)) {
          throw new Error(
            `Fakultas "${data.faculty}" tidak ditemukan. Pastikan fakultas sudah dibuat.`,
          )
        }
        const fid = findFacultyIdByName(merged.faculty)
        const { faculty: _ignored, ...rest } = data
        return updateProdi.mutateAsync({ id, data: { ...rest, faculty_id: fid ?? merged.faculty_id ?? null } })
      },
      deleteProdi: (id: string) => deleteProdi.mutateAsync(id),

      // Lab — BE hanya terima `study_program_id` (wajib, uuid).
      // `head_id` TIDAK disimpan di tabel lab; gunakan menu Data Aslab & Staff.
      addLab: (data: Omit<LabItem, "id">) => {
        const studyProgramId =
          data.studyProgramId ?? data.prodiId ?? null
        if (!studyProgramId) {
          throw new Error("Prodi induk wajib dipilih.")
        }
        const { studyProgramId: _a, prodiId: _b, faculty: _f, ...rest } = data as LabItem
        return createLab.mutateAsync({
          ...rest,
          study_program_id: studyProgramId,
        })
      },
      updateLab: (id: string, data: Partial<LabItem>) => {
        const existing = labList.find((l) => l.id === id)
        const studyProgramId =
          data.studyProgramId ?? data.prodiId ?? existing?.study_program_id ?? null
        const { studyProgramId: _a, prodiId: _b, faculty: _f, ...rest } = data as Partial<LabItem>
        return updateLab.mutateAsync({
          id,
          data: {
            ...rest,
            study_program_id: studyProgramId ?? undefined,
          },
        })
      },
      deleteLab: (id: string) => deleteLab.mutateAsync(id),
    }
  }, [
    facultiesQ.data,
    studyProgramsQ.data,
    labsQ.data,
    facultiesQ.isLoading,
    studyProgramsQ.isLoading,
    labsQ.isLoading,
    facultiesQ.isError,
    studyProgramsQ.isError,
    labsQ.isError,
    createFaculty,
    updateFaculty,
    deleteFaculty,
    createProdi,
    updateProdi,
    deleteProdi,
    createLab,
    updateLab,
    deleteLab,
  ])
}
