"""The assorted-tool fence in prose, and its validation."""

from __future__ import annotations

import json
from html import escape, unescape

from app.markdown import render


def _fence(spec: object) -> str:
    body = spec if isinstance(spec, str) else json.dumps(spec)
    return f"```assorted-tool\n{body}\n```"


def test_valid_fence_renders_wrapper_and_iframe():
    source = _fence(
        {
            "category": "conversions",
            "slug": "length",
            "inputs": {
                "value": {"value": 10, "unit": "m"},
                "from": "m",
                "to": "mm",
            },
        }
    )
    html = render(source)
    assert '<div class="assorted-embed" data-assorted-embed="conversions/length">' in html
    assert 'class="assorted-embed__frame"' in html
    assert 'data-assorted-embed="conversions/length"' in html
    assert 'title="Length"' in html
    assert 'loading="lazy"' in html
    assert "&amp;" in html
    assert (
        'src="https://calculator.projectnova.download/conversions/length'
        '?form=embed&output=answer&value=10&value_unit=m&from=m&to=mm"' in unescape(html)
    )


def test_output_defaults_to_answer_and_theme_is_optional():
    html = render(
        _fence({"category": "strength-of-materials", "slug": "thin-walled-pressure-vessel"})
    )
    assert (
        'src="https://calculator.projectnova.download/strength-of-materials/'
        'thin-walled-pressure-vessel?form=embed&output=answer"' in unescape(html)
    )
    assert 'title="Thin walled pressure vessel"' in html
    assert "theme=" not in html

    dark = render(
        _fence(
            {
                "category": "conversions",
                "slug": "length",
                "theme": "dark",
                "output": ["answer", "formula"],
                "inputs": {"value": 2.5, "value_unit": "km"},
            }
        )
    )
    assert "form=embed&output=answer,formula&theme=dark&value=2.5&value_unit=km" in unescape(dark)


def test_output_accepts_a_single_string_and_deduplicates_a_list():
    single = render(_fence({"category": "conversions", "slug": "length", "output": "chart"}))
    assert "form=embed&output=chart" in unescape(single)

    listed = render(
        _fence(
            {
                "category": "conversions",
                "slug": "length",
                "output": ["data", "answer", "data", "chart"],
            }
        )
    )
    assert "form=embed&output=data,answer,chart" in unescape(listed)


def test_empty_inputs_object_is_fine():
    html = render(_fence({"category": "conversions", "slug": "length", "inputs": {}}))
    assert (
        'src="https://calculator.projectnova.download/conversions/length'
        '?form=embed&output=answer"' in unescape(html)
    )


def test_invalid_json_renders_an_escaped_error_without_an_iframe():
    html = render(_fence("not json"))
    assert '<p class="form-error">' in html
    assert "assorted-tool" in html
    assert "<iframe" not in html


def test_non_object_json_is_refused():
    for raw in ("[]", '"text"', "3", "null"):
        html = render(_fence(raw))
        assert '<p class="form-error">' in html
        assert "<iframe" not in html


def test_bad_category_or_slug_is_refused():
    bad = [
        {"category": "Conversions", "slug": "length"},
        {"category": "conversions", "slug": "Length"},
        {"category": "conversions", "slug": "some_tool"},
        {"category": "conversions", "slug": " length"},
        {"category": "conversions", "slug": "length-"},
        {"category": "conversions", "slug": "-length"},
        {"category": "conversions", "slug": ""},
        {"category": "conversions", "slug": "../secret"},
        {"category": "conversions/x", "slug": "length"},
        {"category": "conversions", "slug": "length?x=1"},
        {"slug": "length"},
        {"category": "conversions"},
        {"category": 1, "slug": "length"},
    ]
    for spec in bad:
        html = render(_fence(spec))
        assert '<p class="form-error">' in html, spec
        assert "<iframe" not in html, spec


def test_bad_output_is_refused():
    bad_outputs = [
        "unknown",
        "answer,formula",
        [],
        "answer,",
        ["answer", "unknown"],
        ["answer", ""],
        ["answer", 1],
        None,
        3,
        {"answer": True},
    ]
    for output in bad_outputs:
        html = render(_fence({"category": "conversions", "slug": "length", "output": output}))
        assert '<p class="form-error">' in html, output
        assert "<iframe" not in html, output


def test_bad_theme_and_unknown_fields_are_refused():
    bad_specs: list[object] = [
        {"category": "conversions", "slug": "length", "theme": "blue"},
        {"category": "conversions", "slug": "length", "theme": "DARK"},
        {"category": "conversions", "slug": "length", "theme": None},
        {"category": "conversions", "slug": "length", "url": "https://evil.example/"},
        {"category": "conversions", "slug": "length", "src": "https://evil.example/"},
        {"category": "conversions", "slug": "length", "host": "evil.example"},
    ]
    for spec in bad_specs:
        html = render(_fence(spec))
        assert '<p class="form-error">' in html, spec
        assert "<iframe" not in html, spec
        assert "evil.example" not in html


def test_bad_inputs_are_refused():
    bad_inputs: list[object] = [
        None,
        [],
        "text",
        3,
        {"value": None},
        {"value": True},
        {"value": [1]},
        {"value": {"unit": "m"}},
        {"value": {"value": 1, "unit": "\n"}},
        {"value": {"value": 1, "unit": 3}},
        {"value": {"value": 1, "extra": 2}},
        {"": 1},
        {"bad key": 1},
        {"bad<key": 1},
        {"form": "page"},
        {"output": "answer"},
        {"input": "{}"},
        {"format": "svg"},
        {"theme": "dark"},
        {"value": float("nan")},
        {"value": float("inf")},
        {"value": "line\nbreak"},
        {"value": ""},
    ]
    for inputs in bad_inputs:
        html = render(_fence({"category": "conversions", "slug": "length", "inputs": inputs}))
        assert '<p class="form-error">' in html, inputs
        assert "<iframe" not in html, inputs


def test_non_finite_json_constants_are_refused():
    raw = '{"category":"conversions","slug":"length","inputs":{"value":NaN}}'
    html = render(_fence(raw))
    assert '<p class="form-error">' in html
    assert "<iframe" not in html


def test_xss_attempts_are_escaped_and_never_become_tags():
    attempts = [
        {
            "category": "<script>alert(1)</script>",
            "slug": "length",
            "inputs": {},
        },
        {
            "category": "conversions",
            "slug": "length",
            "inputs": {
                "value": '"><script>alert(1)</script>',
                "from": '" onload="alert(1)',
            },
        },
        {
            "category": "conversions",
            "slug": "length",
            "inputs": {"value": {"value": '"><img src=x onerror=alert(1)>', "unit": "m"}},
        },
    ]
    for spec in attempts:
        html = render(_fence(spec))
        assert "<script" not in html, spec
        assert "<img" not in html, spec
        assert 'onload="' not in html, spec
        assert "onerror=" not in html, spec
        # Dangerous characters survive only as escaped text or percent-encoded URL.
        assert "&lt;script&gt;" in html or "%3C" in html or "form-error" in html


def test_bad_category_reflected_in_error_text_is_escaped():
    raw = '{"category":"<script>alert(1)</script>","slug":"length"}'
    html = render(_fence(raw))
    assert html == '<p class="form-error">assorted-tool: category must be lower kebab case</p>'
    assert "<script" not in html
    assert escape("<script>") not in html


def test_valid_string_inputs_are_url_encoded():
    html = render(
        _fence(
            {
                "category": "conversions",
                "slug": "length",
                "inputs": {
                    "from": "m",
                    "note": "two words & more",
                    "value": {"value": 5, "unit": "km"},
                },
            }
        )
    )
    assert "from=m&note=two%20words%20%26%20more&value=5&value_unit=km" in unescape(html)


def test_other_code_fences_are_still_plain_code():
    html = render('```assorted\n{"category":"conversions","slug":"length"}\n```')
    assert '<pre class="md-code"><code>' in html
    assert "assorted-embed" not in html
