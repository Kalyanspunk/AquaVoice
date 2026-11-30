import { writeFile } from "node:fs/promises";

import { migrateTestDatabase } from "../tests/postgres";

type Column = {
  table_name: string; column_name: string; data_type: string; udt_name: string;
  is_nullable: string; column_default: string | null; is_generated: string; table_type: string;
};
type Routine = { name: string; result: string; names: string[] | null; types: string[]; default_count: number };
type Enum = { name: string; values: string[] };
type Relationship = {
  table_name: string; constraint_name: string; columns: string[];
  reference_table: string; reference_columns: string[]; unique: boolean;
};

function scalar(type: string) {
  if (["integer", "numeric", "bigint", "smallint", "double precision"].includes(type)) return "number";
  if (type === "boolean") return "boolean";
  if (type === "json" || type === "jsonb") return "Json";
  return "string";
}

async function main() {
  const db = await migrateTestDatabase();
  try {
    const { rows: columns } = await db.query<Column>(`
      select c.table_name, c.column_name, c.data_type, c.udt_name, c.is_nullable, c.column_default, c.is_generated, t.table_type
      from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' order by c.table_name, c.ordinal_position
    `);
    const { rows: enums } = await db.query<Enum>(`
      select t.typname name, array_agg(e.enumlabel::text order by e.enumsortorder) values
      from pg_enum e join pg_type t on t.oid=e.enumtypid join pg_namespace n on n.oid=t.typnamespace
      where n.nspname='public' group by t.typname order by t.typname
    `);
    const { rows: routines } = await db.query<Routine>(`
      select p.proname name, format_type(p.prorettype, null) result, p.proargnames names, p.pronargdefaults::int default_count,
        array(select format_type(a, null) from unnest(p.proargtypes) a) types
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname like 'aq_%' order by p.proname
    `);
    const { rows: keys } = await db.query<Relationship>(`
      select t.relname table_name, c.conname constraint_name, rt.relname reference_table,
        array(select a.attname::text from unnest(c.conkey) with ordinality k(num, ord)
          join pg_attribute a on a.attrelid=t.oid and a.attnum=k.num order by k.ord) columns,
        array(select a.attname::text from unnest(c.confkey) with ordinality k(num, ord)
          join pg_attribute a on a.attrelid=rt.oid and a.attnum=k.num order by k.ord) reference_columns,
        exists(select 1 from pg_constraint u where u.conrelid=t.oid and u.contype in ('p','u') and u.conkey=c.conkey) "unique"
      from pg_constraint c join pg_class t on t.oid=c.conrelid join pg_class rt on rt.oid=c.confrelid
        join pg_namespace n on n.oid=t.relnamespace join pg_namespace rn on rn.oid=rt.relnamespace
      where n.nspname='public' and rn.nspname='public' and c.contype='f' order by t.relname,c.conname
    `);
    const type = (column: Column) => (column.data_type === "USER-DEFINED"
      ? `Database["public"]["Enums"]["${column.udt_name}"]` : scalar(column.data_type)) +
      (column.is_nullable === "YES" ? " | null" : "");
    const namesByType = (relation: string) => [...new Set(columns.filter(({ table_type }) => table_type === relation).map(({ table_name }) => table_name))];
    const views = namesByType("VIEW").map((view) => {
      const fields = columns.filter(({ table_name }) => table_name === view).map((field) => `          ${field.column_name}: ${type(field)};`);
      return `      ${view}: {\n        Row: {\n${fields.join("\n")}\n        };\n        Relationships: [];\n      };`;
    });
    const tables = namesByType("BASE TABLE").map((table) => {
      const fields = columns.filter(({ table_name }) => table_name === table);
      const block = (mode: "Row" | "Insert" | "Update") => {
        const members = fields.filter((field) => mode === "Row" || field.is_generated !== "ALWAYS").map((field) => {
          const optional = mode === "Update" || (mode === "Insert" && (field.is_nullable === "YES" || field.column_default));
          return `          ${field.column_name}${optional ? "?" : ""}: ${type(field)};`;
        });
        return `        ${mode}: {\n${members.join("\n")}\n        };`;
      };
      const relationships = keys.filter(({ table_name }) => table_name === table).map((key) =>
        `          { foreignKeyName: ${JSON.stringify(key.constraint_name)}; columns: ${JSON.stringify(key.columns)}; isOneToOne: ${key.unique}; referencedRelation: ${JSON.stringify(key.reference_table)}; referencedColumns: ${JSON.stringify(key.reference_columns)} },`);
      return `      ${table}: {\n${["Row", "Insert", "Update"].map((mode) => block(mode as Parameters<typeof block>[0])).join("\n")}\n        Relationships: [${relationships.length ? `\n${relationships.join("\n")}\n        ` : ""}];\n      };`;
    });
    const functions = routines.map(({ name, names, types, result, default_count }) => {
      const args = names?.map((arg, index) => `${arg}${index >= types.length - default_count ? "?" : ""}: ${scalar(types[index])}`).join("; ");
      return `      ${name}: { Args: ${args ? `{ ${args} }` : "Record<PropertyKey, never>"}; Returns: ${scalar(result)} };`;
    });
    const output = `// Generated from the AquaVoice migrations with npm run db:types.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
${tables.join("\n")}
    };
    Views: ${views.length ? `{\n${views.join("\n")}\n    }` : "Record<never, never>"};
    Functions: {
${functions.join("\n")}
    };
    Enums: {
${enums.map(({ name, values }) => `      ${name}: ${values.map((value) => JSON.stringify(value)).join(" | ")};`).join("\n")}
    };
    CompositeTypes: Record<never, never>;
  };
};
`;
    await writeFile(new URL("../src/types/database.ts", import.meta.url), output, "utf8");
  } finally {
    await db.close();
  }
}

void main();
