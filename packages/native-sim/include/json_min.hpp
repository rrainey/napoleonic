#pragma once

#include <cctype>
#include <cstdlib>
#include <map>
#include <stdexcept>
#include <string>
#include <vector>

namespace nap {

struct JsonValue {
  enum Type { J_NULL, J_BOOL, J_NUM, J_STR, J_ARR, J_OBJ } type = J_NULL;
  bool b = false;
  double num = 0.0;
  std::string str;
  std::vector<JsonValue> arr;
  std::map<std::string, JsonValue> obj;

  bool isNull() const { return type == J_NULL; }
  bool has(const std::string& k) const { return type == J_OBJ && obj.find(k) != obj.end(); }
  const JsonValue& at(const std::string& k) const {
    auto it = obj.find(k);
    if (it == obj.end()) throw std::runtime_error("Missing JSON key: " + k);
    return it->second;
  }
  double getNum(const std::string& k, double defVal = 0.0) const {
    auto it = obj.find(k);
    if (it == obj.end() || it->second.type != J_NUM) return defVal;
    return it->second.num;
  }
  int getInt(const std::string& k, int defVal = 0) const {
    return static_cast<int>(getNum(k, static_cast<double>(defVal)));
  }
  std::string getStr(const std::string& k, const std::string& defVal = "") const {
    auto it = obj.find(k);
    if (it == obj.end() || it->second.type != J_STR) return defVal;
    return it->second.str;
  }
  bool getBool(const std::string& k, bool defVal = false) const {
    auto it = obj.find(k);
    if (it == obj.end() || it->second.type != J_BOOL) return defVal;
    return it->second.b;
  }
};

class JsonParser {
  const std::string& s_;
  size_t pos_ = 0;

  void skipWs() {
    while (pos_ < s_.size() && std::isspace(static_cast<unsigned char>(s_[pos_]))) pos_++;
  }

  std::string parseString() {
    if (s_[pos_] != '"') throw std::runtime_error("Expected '\"'");
    pos_++;
    std::string out;
    while (pos_ < s_.size()) {
      char c = s_[pos_++];
      if (c == '"') return out;
      if (c == '\\') {
        if (pos_ >= s_.size()) throw std::runtime_error("Unterminated escape");
        char e = s_[pos_++];
        switch (e) {
          case '"': out.push_back('"'); break;
          case '\\': out.push_back('\\'); break;
          case '/': out.push_back('/'); break;
          case 'b': out.push_back('\b'); break;
          case 'f': out.push_back('\f'); break;
          case 'n': out.push_back('\n'); break;
          case 'r': out.push_back('\r'); break;
          case 't': out.push_back('\t'); break;
          case 'u': {
            if (pos_ + 4 > s_.size()) throw std::runtime_error("Bad \\u escape");
            unsigned int code = std::stoul(s_.substr(pos_, 4), nullptr, 16);
            pos_ += 4;
            if (code < 0x80) out.push_back(static_cast<char>(code));
            else if (code < 0x800) {
              out.push_back(static_cast<char>(0xC0 | (code >> 6)));
              out.push_back(static_cast<char>(0x80 | (code & 0x3F)));
            } else {
              out.push_back(static_cast<char>(0xE0 | (code >> 12)));
              out.push_back(static_cast<char>(0x80 | ((code >> 6) & 0x3F)));
              out.push_back(static_cast<char>(0x80 | (code & 0x3F)));
            }
            break;
          }
          default: out.push_back(e); break;
        }
      } else {
        out.push_back(c);
      }
    }
    throw std::runtime_error("Unterminated string");
  }

  JsonValue parseVal() {
    skipWs();
    if (pos_ >= s_.size()) throw std::runtime_error("Unexpected EOF in JSON");
    char c = s_[pos_];
    if (c == '{') {
      pos_++;
      JsonValue v;
      v.type = JsonValue::J_OBJ;
      skipWs();
      if (pos_ < s_.size() && s_[pos_] == '}') {
        pos_++;
        return v;
      }
      while (true) {
        skipWs();
        std::string key = parseString();
        skipWs();
        if (pos_ >= s_.size() || s_[pos_] != ':') throw std::runtime_error("Expected ':'");
        pos_++;
        v.obj.emplace(std::move(key), parseVal());
        skipWs();
        if (pos_ < s_.size() && s_[pos_] == ',') {
          pos_++;
          continue;
        }
        if (pos_ < s_.size() && s_[pos_] == '}') {
          pos_++;
          return v;
        }
        throw std::runtime_error("Expected ',' or '}'");
      }
    }
    if (c == '[') {
      pos_++;
      JsonValue v;
      v.type = JsonValue::J_ARR;
      skipWs();
      if (pos_ < s_.size() && s_[pos_] == ']') {
        pos_++;
        return v;
      }
      while (true) {
        v.arr.push_back(parseVal());
        skipWs();
        if (pos_ < s_.size() && s_[pos_] == ',') {
          pos_++;
          continue;
        }
        if (pos_ < s_.size() && s_[pos_] == ']') {
          pos_++;
          return v;
        }
        throw std::runtime_error("Expected ',' or ']'");
      }
    }
    if (c == '"') {
      JsonValue v;
      v.type = JsonValue::J_STR;
      v.str = parseString();
      return v;
    }
    if (c == 't' && s_.compare(pos_, 4, "true") == 0) {
      pos_ += 4;
      JsonValue v;
      v.type = JsonValue::J_BOOL;
      v.b = true;
      return v;
    }
    if (c == 'f' && s_.compare(pos_, 5, "false") == 0) {
      pos_ += 5;
      JsonValue v;
      v.type = JsonValue::J_BOOL;
      v.b = false;
      return v;
    }
    if (c == 'n' && s_.compare(pos_, 4, "null") == 0) {
      pos_ += 4;
      return JsonValue{};
    }
    // Number
    const char* start = s_.c_str() + pos_;
    char* end = nullptr;
    double val = std::strtod(start, &end);
    if (end == start) throw std::runtime_error("Invalid JSON token");
    pos_ = static_cast<size_t>(end - s_.c_str());
    JsonValue v;
    v.type = JsonValue::J_NUM;
    v.num = val;
    return v;
  }

 public:
  explicit JsonParser(const std::string& s) : s_(s) {}
  JsonValue parse() { return parseVal(); }
};

inline JsonValue parseJson(const std::string& s) {
  JsonParser p(s);
  return p.parse();
}

inline std::string jsonEscape(const std::string& s) {
  std::string out;
  out.reserve(s.size() + 4);
  for (char c : s) {
    if (c == '"') out += "\\\"";
    else if (c == '\\') out += "\\\\";
    else if (c == '\n') out += "\\n";
    else if (c == '\r') out += "\\r";
    else out.push_back(c);
  }
  return out;
}

} // namespace nap
