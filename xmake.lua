set_languages("cxx17")
if is_plat("windows") then -- for MSVC
    add_cxflags("/utf-8")
    add_ldflags("/subsystem:console")
end

-- manual configuration
local PYTHON_PATH = "D:/Python/"

target("SandBox")
    add_rules("qt.application")
    set_targetdir("build")

    add_files("*.h")
    add_files("*.cpp")
    add_files("*.ui")

    add_includedirs(PYTHON_PATH .. "include")
    add_linkdirs(PYTHON_PATH .. "libs")

    add_frameworks("QtWidgets")
    add_frameworks("QtCharts")
    add_frameworks("QtSql")
