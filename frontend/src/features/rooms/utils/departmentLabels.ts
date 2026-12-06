import type { WorkspaceDepartment } from "@/core/auth/authStore"

/**
 * Susun label hierarki unit organisasi yang mudah dibaca manusia.
 *
 * `WorkspaceDepartment.path` berisi UUID (`/uuid-1/uuid-2/`), bukan nama,
 * jadi tidak bisa langsung ditampilkan. Label dibangun dari rantai
 * `parent_id` → nama, dipisahkan " / ".
 */
export function buildDepartmentLabels(
  departments: WorkspaceDepartment[],
): Map<string, string> {
  const byId = new Map(departments.map((d) => [d.id, d]))
  const labels = new Map<string, string>()

  const resolve = (dept: WorkspaceDepartment): string => {
    const cached = labels.get(dept.id)
    if (cached) return cached
    const parent = dept.parent_id ? byId.get(dept.parent_id) : undefined
    const prefix = parent ? resolve(parent) : ""
    const label = prefix ? `${prefix} / ${dept.name}` : dept.name
    labels.set(dept.id, label)
    return label
  }

  for (const dept of departments) resolve(dept)
  return labels
}
