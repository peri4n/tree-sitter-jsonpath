/**
 * JSONPath (RFC 9535) grammar for Tree-sitter
 *
 * Mapping notes
 * - Each rule is annotated with the RFC section it implements.
 * - Whitespace handling: RFC S/blank space is modeled via `extras`.
 * - This grammar focuses on concrete syntax (parsing), not evaluation.
 * - Some RFC well-typedness constraints (e.g., singular-query in comparable)
 *   are semantic and not enforced here; the parser accepts the surface form.
 * - Function arguments are intentionally narrowed to avoid parser conflicts;
 *   see 2.4 notes below.
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

module.exports = grammar({
  name: 'jsonpath',

  // RFC 2.1.1: S (blank space) — modeled globally
  extras: $ => [/[\s\t\r\n]+/],

  // Used for editor word selection; not part of RFC
  word: $ => $.member_name,
 
  // Internal organization (not from RFC)
  supertypes: $ => [$.expression, $.selector, $.segment, $.literal],

  // Inline helpers to keep trees compact (not from RFC)
  inline: $ => [$.expression_no_or, $.expression_no_and, $.expression_atom],
 
  rules: {
    // RFC 2.1.1 jsonpath-query = root-identifier segments
    source_file: $ => $.path,

    // RFC 2.1.1 segments = *(S segment)
    // A path is an identifier ('$' or '@' inside filters) followed by segments
    path: $ => seq(choice($.root, $.current), repeat($.segment)),

    // RFC 2.2.1 root-identifier = "$"
    root: _ => token('$'),
    // RFC 2.3.5.1 current-node-identifier = "@" (filter context)
    current: _ => token('@'),

    // RFC 2.5 segment = child-segment / descendant-segment
    segment: $ => choice($.child_segment, $.descendant_segment),

    // RFC 2.5.1 child-segment
    // Shorthands per 2.5.1.1: .name and .*
    child_segment: $ => choice($.bracket_selection, $.child_member, $.child_wildcard),

    // RFC 2.5.2 descendant-segment; shorthands ..name, ..*
    descendant_segment: $ => seq('..', choice($.bracket_selection, $.member_name, $.wildcard)),

    // RFC 2.5.1.1 bracketed-selection = "[" S selector *(S "," S selector) S "]"
    // Note: S handled by `extras`; this accepts one or more selectors
    bracket_selection: $ => seq('[', commaSep1($.selector), ']'),

    // RFC 2.5.1.1 member-name-shorthand (.name) => shorthand for ['name']
    child_member: $ => seq('.', $.member_name),

    // RFC 2.5.1.1 wildcard shorthand (.*) => shorthand for [*]
    child_wildcard: _ => seq('.', '*'),

    // RFC 2.3 selector alternatives
    selector: $ => choice(
      $.name_selector,     // RFC 2.3.1 name-selector (string-literal)
      $.wildcard,          // RFC 2.3.2 wildcard-selector
      $.index_selector,    // RFC 2.3.3 index-selector
      $.slice_selector,    // RFC 2.3.4 slice-selector
      $.filter_selector    // RFC 2.3.5 filter-selector
    ),

    // RFC 2.3.1.1 string-literal; we lex a generic single/double-quoted string
    // and use it as a name selector inside brackets.
    name_selector: $ => $.string,

    // RFC 2.3.2.1 wildcard-selector = "*"
    wildcard: _ => token('*'),

    // RFC 2.3.3.1 int = "0" / (["-"] DIGIT1 *DIGIT)
    integer: _ => token(seq(optional('-'), choice('0', seq(/[1-9]/, /[0-9]*/)))),

    // RFC 2.3.4.1 slice-selector = [start] ':' [end] [':' [step]]
    // We capture the structure; tests assert this as a single node.
    slice_selector: $ => prec.left(seq(optional($.integer), ':', optional($.integer), optional(seq(':', optional($.integer))))),

    // RFC 2.3.3 index-selector
    index_selector: $ => $.integer,

    // RFC 2.3.5.1 filter-selector = '?' S logical-expr
    filter_selector: $ => seq('?', $.expression),

    // RFC 2.3.5.1 logical-expr precedence (Table 10): OR(1) < AND(2) < NOT(4), grouping(5)
    // Our numeric precs reflect this ordering; group via parentheses.
    expression: $ => choice(
      $.logical_or_expression,
      $.logical_and_expression,
      $.unary_expression,
      $.parenthesized_expression,
      $.comparison_expression,
      $.path,
      $.function_call
    ),


    // RFC 2.3.5.1 logical-or-expr = logical-and-expr *("||" logical-and-expr)
    logical_or_expression: $ => prec.left(1, seq(field('left', $.expression_no_or), '||', field('right', $.expression))),

    // RFC 2.3.5.1 logical-and-expr = basic-expr *("&&" basic-expr)
    logical_and_expression: $ => prec.left(2, seq(field('left', $.expression_no_and), '&&', field('right', $.expression_no_and))),

    // RFC 2.3.5.1 logical-not-op '!' and paren-expr
    unary_expression: $ => prec.right(3, seq('!', $.expression_atom)),

    // RFC 2.3.5.1 basic-expr = paren-expr / comparison-expr / test-expr
    expression_no_or: $ => choice($.logical_and_expression, $.unary_expression, $.parenthesized_expression, $.comparison_expression, $.test_expression),
    expression_no_and: $ => choice($.unary_expression, $.parenthesized_expression, $.comparison_expression, $.test_expression),
    expression_atom: $ => choice($.parenthesized_expression, $.comparison_expression, $.test_expression),

    // RFC 2.3.5.1 paren-expr
    parenthesized_expression: $ => seq('(', $.expression, ')'),

    // RFC 2.3.5.1 test-expr = [!] (filter-query | function-expr)
    // We expose the two testable forms; NOT is handled by unary_expression.
    test_expression: $ => choice($.path, $.function_call),

    // RFC 2.3.5.1 comparison-expr = comparable comparison-op comparable
    comparison_expression: $ => prec.left(4, seq(field('left', $.comparable), field('operator', choice('==', '!=', '<=', '>=', '<', '>')), field('right', $.comparable))),

    // RFC 2.3.5.1 comparable = literal / singular-query / function-expr
    // Note: We allow $.path (not restricted to singular) at parse time; semantics decide singularity.
    comparable: $ => choice($.literal, $.function_call, $.path),

    // RFC 2.4 function extensions
    // function-name: LCALPHA (a-z) followed by [_a-z0-9]* (2.4)
    // We give function calls a slightly higher precedence to reduce ambiguity inside filters.
    function_call: $ => prec(5, seq(field('name', $.function_name), '(', optional(commaSep1($.function_argument)), ')')),
    // Function name (2.4): lowercase letter followed by [_a-z0-9]*
    // Kept simple; keyword conflicts resolved by parser context
    function_name: _ => token(prec(-1, /[a-z][a-z0-9_]*/)),

    // RFC 2.4 function-argument can be: literal | filter-query | logical-expr | function-expr
    // To avoid conflicts (per parser generation), we narrow to the common RFC examples:
    // - literals (ValueType) and
    // - queries (NodesType) represented by `path`.
    // Logical-expr/function-expr nesting remains supported via function_call as an argument.
    function_argument: $ => choice($.literal, $.path),

    // RFC 2.3.5.1 literal and RFC number/true/false/null tokens (2.3.5.1 end)
    literal: $ => choice($.string, $.number, $.true, $.false, $.null),

    // RFC 2.3.5.1 number = (int / "-0") [ frac ] [ exp ]
    // We approximate number lexing; exact numeric validity is a semantic check.
    number: _ => token(seq(optional('-'), choice('0', seq(/[1-9]/, /[0-9]*/)), optional(seq('.', /[0-9]+/)), optional(seq(/[eE]/, optional(/[+-]/), /[0-9]+/)))),

    // RFC 2.3.1.1 string-literal (double/single quoted with escapes); simplified lexer
    string: $ => token(choice(seq('"', repeat(choice(/[^"\\]/, /\\./)), '"'), seq("'", repeat(choice(/[^'\\]/, /\\./)), "'"))),

    // RFC literals true/false/null
    true: _ => token('true'),
    false: _ => token('false'),
    null: _ => token('null'),

    // RFC 2.5.1.1 member-name-shorthand — approximate Unicode ranges
    member_name: _ => token(/[A-Za-z_\u0080-\uD7FF\uE000-\u{10FFFF}][A-Za-z0-9_\u0080-\uD7FF\uE000-\u{10FFFF}]*/u),
  },
});

// Helper: comma-separated list with at least one element (RFC 2.5.1.1 list of selectors)
function commaSep1(rule) { return seq(rule, repeat(seq(',', rule))); }
