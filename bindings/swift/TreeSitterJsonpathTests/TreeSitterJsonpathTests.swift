import XCTest
import SwiftTreeSitter
import TreeSitterJsonpath

final class TreeSitterJsonpathTests: XCTestCase {
    func testCanLoadGrammar() throws {
        let parser = Parser()
        let language = Language(language: tree_sitter_jsonpath())
        XCTAssertNoThrow(try parser.setLanguage(language),
                         "Error loading Jsonpath grammar")
    }
}
