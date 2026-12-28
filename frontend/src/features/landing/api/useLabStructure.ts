/**
 * @features/landing/api/useLabStructure
 *
 * Struktur laboratorium untuk beranda. Sumber utamanya database: unit kerja,
 * grup prodi, dan ruang lab. Detail visual yang belum ada di database (foto
 * ruang, profil, daftar aslab) diambil dari data statis `labStructure` dan
 * dicocokkan berdasarkan kode unit, jadi daftar unit tetap mengikuti database.
 */

import { useMemo } from "react"
import {
  labData as staticLabData,
  type LabData,
  type LabPerson,
  type LabSubLab,
  type LabUnit,
} from "@/features/landing/data/labStructure"
import { useLandingContent } from "@/features/landing/api/useLandingContent"

function mergeSubLab(
  code: string,
  name: string,
  rooms: { location: string | null; capacity: number | null }[],
  staticSub: LabSubLab | undefined,
): LabSubLab {
  const room = rooms[0]
  return {
    code,
    name,
    location: room?.location || staticSub?.location || "",
    capacity: room?.capacity ? `${room.capacity} Workstation` : staticSub?.capacity || "",
    hours: staticSub?.hours ?? "",
    photo: staticSub?.photo ?? "",
    profile: staticSub?.profile ?? "",
    facilities: staticSub?.facilities ?? [],
    aslab: staticSub?.aslab ?? [],
  }
}

export function useLabStructure() {
  const { labs } = useLandingContent()

  return useMemo<LabData>(() => {
    if (!labs?.groups?.length) return staticLabData

    const staticUnitsByCode = new Map(staticLabData.labUnits.map((unit) => [unit.code, unit]))

    const labUnits: LabUnit[] = labs.groups.map((group) => {
      const staticUnit = staticUnitsByCode.get(group.code)
      const subLabs: LabSubLab[] = group.units.map((unit) =>
        mergeSubLab(
          unit.code,
          unit.name,
          unit.rooms,
          staticUnit?.subLabs.find((sub) => sub.code === unit.code),
        ),
      )

      return {
        code: group.code,
        prodi: group.name,
        jurusan: staticUnit?.jurusan ?? "",
        kaprodi: staticUnit?.kaprodi ?? "",
        sekprodi: staticUnit?.sekprodi ?? "",
        plp: staticUnit?.plp ?? ({} as LabPerson),
        asprak: staticUnit?.asprak ?? [],
        subLabCount: subLabs.length,
        subLabs,
      }
    })

    return {
      ...staticLabData,
      meta: {
        ...staticLabData.meta,
        totalLabUnits: labUnits.length,
        totalSubLabs: labUnits.reduce((sum, unit) => sum + unit.subLabs.length, 0),
      },
      labUnits,
    }
  }, [labs])
}
