/** The string unions and enums of the code, and what a value or a type written in a file stands for - pure. */
import type * as babel from '@babel/types';
import { walkNodes } from '../../helpers';
import type { ParsedFile } from '../../seams';
import { isConstant } from './conditions';

type Declared = { file: string; type: babel.TSTypeAliasDeclaration | babel.TSEnumDeclaration };

export function makeValueSets(
  parsed: Map<string, ParsedFile>,
  resolve: (from: string, source: string) => string | undefined
) {
  const declared = new Map<string, Declared[]>();
  /** The values of every enum and of every union of strings. */
  const sets: Set<string>[] = [];
  for (const [file, { ast }] of parsed) {
    walkNodes(ast, (node) => {
      if (node.type === 'TSEnumDeclaration' || node.type === 'TSTypeAliasDeclaration') {
        const { name } = node.id;
        declared.set(name, [...(declared.get(name) ?? []), { file, type: node }]);
      }
      if (node.type === 'TSEnumDeclaration') {
        const values = [...membersOf(node).values()];
        sets.push(new Set(values.filter((value): value is string => value !== undefined)));
      } else if (node.type === 'TSUnionType') {
        const strings = node.types.flatMap((part) =>
          part.type === 'TSLiteralType' && part.literal.type === 'StringLiteral'
            ? [part.literal.value]
            : []
        );
        if (strings.length > 1) sets.push(new Set(strings));
      }
    });
  }

  /** Where a type the file names is declared; undefined when that is not certain. */
  const declarationOf = (file: string, local: string): Declared | undefined => {
    const from = parsed.get(file)?.imports.find(({ locals }) => locals.includes(local));
    const name = from ? from.names[from.locals.indexOf(local)] : local;
    const target = from ? resolve(file, from.source) : file;
    const all = declared.get(name) ?? [];
    const exact = all.filter((each) => each.file === target);
    if (exact.length > 0) return exact.length === 1 ? exact[0] : undefined;
    // Imported through an index file: it is the only one with that name.
    return from && target && all.length === 1 ? all[0] : undefined;
  };

  /** What a string or an `Enum.Member` written in the file is when it runs, if that is known. */
  const valueOf = (file: string, node: babel.Node): string | undefined => {
    if (node.type === 'StringLiteral') return node.value;
    if (!isConstant(node)) return undefined;
    const type = declarationOf(file, node.object.name)?.type;
    return type?.type === 'TSEnumDeclaration' ? membersOf(type).get(node.property.name) : undefined;
  };

  /** Every value of a type as the code writes it; undefined when they cannot all be known. */
  const textsOfType = (file: string, type: babel.Node, left = 5): string[] | undefined => {
    if (type.type === 'TSBooleanKeyword') return ['true', 'false'];
    if (type.type === 'TSNullKeyword') return ['null'];
    if (type.type === 'TSUndefinedKeyword') return ['undefined'];
    if (type.type === 'TSLiteralType') {
      const { literal } = type;
      if (literal.type === 'StringLiteral') return [`'${literal.value}'`];
      const isPlain = literal.type === 'NumericLiteral' || literal.type === 'BooleanLiteral';
      return isPlain ? [String(literal.value)] : undefined;
    }
    if (type.type === 'TSUnionType') {
      const texts = new Set<string>();
      for (const part of type.types) {
        const known = textsOfType(file, part, left);
        if (!known) return undefined;
        known.forEach((text) => texts.add(text));
      }
      return [...texts];
    }
    if (type.type !== 'TSTypeReference' || type.typeName.type !== 'Identifier' || left === 0) {
      return undefined;
    }
    const { name } = type.typeName;
    const found = declarationOf(file, name);
    if (found?.type.type === 'TSEnumDeclaration') {
      return [...membersOf(found.type).keys()].map((member) => `${name}.${member}`);
    }
    return found && textsOfType(found.file, found.type.typeAnnotation, left - 1);
  };

  return { sets, valueOf, textsOfType };
}

/** The members of an enum and what each one is, a number as text. */
function membersOf({ members }: babel.TSEnumDeclaration): Map<string, string | undefined> {
  const values = new Map<string, string | undefined>();
  let next: number | undefined = 0;
  for (const { id, initializer } of members) {
    if (initializer) next = initializer.type === 'NumericLiteral' ? initializer.value : undefined;
    const counted = next === undefined ? undefined : String(next);
    values.set(
      id.type === 'Identifier' ? id.name : id.value,
      initializer?.type === 'StringLiteral' ? initializer.value : counted
    );
    if (next !== undefined) next += 1;
  }
  return values;
}
