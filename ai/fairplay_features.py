"""
Reusable Stylometric & Structural Code Feature Extractor for 3adela AI Fair-Play.
Works identically in local training, local inference, and AWS SageMaker inference.
"""
import re
import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin

_IDENT_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_COMMENT_RE = re.compile(r"^\s*(#|//|/\*|\*)")
_OP_RE = re.compile(r"[+\-*/%=<>!&|^~?:]")
_BRACKET_RE = re.compile(r"[()\[\]{}]")


FEATURE_NAMES = [
    "char_len",
    "log_char_len",
    "line_count",
    "avg_line_len",
    "std_line_len",
    "max_line_len",
    "blank_line_ratio",
    "comment_line_ratio",
    "avg_indent",
    "std_indent",
    "tab_indent_ratio",
    "space_ratio",
    "digit_ratio",
    "upper_ratio",
    "operator_ratio",
    "bracket_ratio",
    "semicolon_ratio",
    "ident_count",
    "avg_ident_len",
    "unique_ident_ratio",
    "single_char_ident_ratio",
    "snake_case_ratio",
    "camel_case_ratio",
]


def extract_single_code_features(code: str) -> list:
    if not isinstance(code, str) or not code:
        return [0.0] * len(FEATURE_NAMES)

    char_len = float(len(code))
    log_char_len = float(np.log1p(char_len))

    lines = code.splitlines()
    n_lines = max(len(lines), 1)
    line_lens = [len(ln) for ln in lines]
    avg_line_len = float(sum(line_lens) / n_lines)
    std_line_len = float(np.std(line_lens)) if n_lines > 1 else 0.0
    max_line_len = float(max(line_lens)) if line_lens else 0.0

    blank_lines = 0
    comment_lines = 0
    tab_indents = 0
    indents = []

    for ln in lines:
        stripped = ln.lstrip()
        if not stripped:
            blank_lines += 1
            continue
        indent_len = len(ln) - len(stripped)
        indents.append(indent_len)
        if ln.startswith("\t"):
            tab_indents += 1
        if _COMMENT_RE.match(ln):
            comment_lines += 1

    non_blank = max(len(indents), 1)
    blank_line_ratio = float(blank_lines / n_lines)
    comment_line_ratio = float(comment_lines / n_lines)
    avg_indent = float(sum(indents) / non_blank) if indents else 0.0
    std_indent = float(np.std(indents)) if len(indents) > 1 else 0.0
    tab_indent_ratio = float(tab_indents / non_blank)

    space_ratio = float(sum(1 for c in code if c == " ") / char_len)
    digit_ratio = float(sum(1 for c in code if c.isdigit()) / char_len)
    upper_ratio = float(sum(1 for c in code if c.isupper()) / char_len)
    operator_ratio = float(len(_OP_RE.findall(code)) / char_len)
    bracket_ratio = float(len(_BRACKET_RE.findall(code)) / char_len)
    semicolon_ratio = float(code.count(";") / n_lines)

    idents = _IDENT_RE.findall(code)
    n_idents = len(idents)
    if n_idents > 0:
        avg_ident_len = float(sum(len(tok) for tok in idents) / n_idents)
        unique_ident_ratio = float(len(set(idents)) / n_idents)
        single_char_ident_ratio = float(sum(1 for tok in idents if len(tok) == 1) / n_idents)
        snake_case_ratio = float(sum(1 for tok in idents if "_" in tok and len(tok) > 1) / n_idents)
        camel_case_ratio = float(
            sum(1 for tok in idents if any(c.isupper() for c in tok[1:]) and any(c.islower() for c in tok))
            / n_idents
        )
    else:
        avg_ident_len = 0.0
        unique_ident_ratio = 0.0
        single_char_ident_ratio = 0.0
        snake_case_ratio = 0.0
        camel_case_ratio = 0.0

    return [
        char_len,
        log_char_len,
        float(n_lines),
        avg_line_len,
        std_line_len,
        max_line_len,
        blank_line_ratio,
        comment_line_ratio,
        avg_indent,
        std_indent,
        tab_indent_ratio,
        space_ratio,
        digit_ratio,
        upper_ratio,
        operator_ratio,
        bracket_ratio,
        semicolon_ratio,
        float(n_idents),
        avg_ident_len,
        unique_ident_ratio,
        single_char_ident_ratio,
        snake_case_ratio,
        camel_case_ratio,
    ]


class CodeStylometricExtractor(BaseEstimator, TransformerMixin):
    """Extracts 23 numerical stylometric features from an iterable of code strings."""

    def fit(self, X, y=None):
        return self

    def transform(self, X):
        feats = [extract_single_code_features(code) for code in X]
        return np.asarray(feats, dtype=np.float32)

    def get_feature_names_out(self, input_features=None):
        return np.asarray(FEATURE_NAMES, dtype=object)
